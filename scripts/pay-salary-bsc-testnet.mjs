// Pay an encrypted demo salary on BSC Testnet and decrypt it as the employee.
// BSC Testnet (Chapel, chainId 97) ONLY. Testnet funds only, no real money.
// Uses the official @fhevm/sdk bscTestnet chain definition (relayer
// https://relayer.testnet.zama.org). Private keys are read locally from
// ../../{testnet,employee-testnet}-wallet.json and never printed.
// Idempotent: if a salary handle already exists on-chain, no new pay tx.
// Usage: node --use-env-proxy scripts/pay-salary-bsc-testnet.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, formatEther, parseGwei } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bscTestnet as viemBscTestnet, sepolia as viemSepolia } from 'viem/chains';
import { createFhevmClient, initFhevmRuntime, setFhevmRuntimeConfig } from '@fhevm/sdk/viem';
import { bscTestnet as fhevmBscTestnet, sepolia as fhevmSepolia } from '@fhevm/sdk/chains';

const AMOUNT = 5000n;
const rpc = process.env.BSC_TESTNET_RPC || 'https://bsc-testnet.drpc.org';
const MAX_GAS_PRICE = parseGwei('5');
const MAX_COST_WEI = 50_000_000_000_000_000n; // 0.05 tBNB hard cap
const ZERO_HANDLE = '0x' + '0'.repeat(64);

const deployment = JSON.parse(readFileSync(new URL('../deployment-bsc-testnet.json', import.meta.url), 'utf8'));
const contractAddress = deployment.contractAddress;
const employerWallet = JSON.parse(readFileSync(new URL('../../testnet-wallet.json', import.meta.url), 'utf8'));
const employeeWallet = JSON.parse(readFileSync(new URL('../../employee-testnet-wallet.json', import.meta.url), 'utf8'));
const employer = privateKeyToAccount(employerWallet.privateKey);
const employee = privateKeyToAccount(employeeWallet.privateKey);
if (employer.address.toLowerCase() !== employerWallet.address.toLowerCase()) process.exit(2);
if (employee.address.toLowerCase() !== employeeWallet.address.toLowerCase()) process.exit(2);
console.log(`contract=${contractAddress} employer=${employer.address} employee=${employee.address}`);

const artifact = JSON.parse(
  readFileSync(new URL('../artifacts/contracts/GajiRahasia.sol/GajiRahasia.json', import.meta.url), 'utf8'),
);
const transport = http(rpc, { retryCount: 6, retryDelay: 3000, timeout: 30_000 });
const publicClient = createPublicClient({ chain: viemBscTestnet, transport });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withRetry(label, fn) {
  let last;
  for (let i = 0; i < 6; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      console.log(`retry ${label} ${i + 1}: ${e.shortMessage || e.message}`);
      await sleep(4000);
    }
  }
  throw last;
}

const recordUrl = new URL('../pay-salary-bsc-testnet.json', import.meta.url);
let record = existsSync(recordUrl) ? JSON.parse(readFileSync(recordUrl, 'utf8')) : {};
const save = () => writeFileSync(recordUrl, JSON.stringify(record, null, 2) + '\n');

const chainId = await withRetry('chainId', () => publicClient.getChainId());
if (chainId !== 97) {
  console.error(`Unexpected chainId ${chainId}; aborting (testnet 97 only).`);
  process.exit(2);
}
await sleep(1500);
let handle = await withRetry('salaryBalanceOf', () =>
  publicClient.readContract({
    address: contractAddress,
    abi: artifact.abi,
    functionName: 'salaryBalanceOf',
    args: [employee.address],
  }),
);
console.log(`salaryHandle(before)=${handle}`);

setFhevmRuntimeConfig({ singleThread: true });
await initFhevmRuntime();
// BSC Testnet has no KMSGeneration contract; the SDK requires verifying the
// FHE public key/CRS against Ethereum Sepolia (same testnet relayer).
const sepoliaClient = createPublicClient({
  chain: viemSepolia,
  transport: http(process.env.SEPOLIA_RPC || 'https://sepolia.drpc.org', {
    retryCount: 6,
    retryDelay: 3000,
    timeout: 30_000,
  }),
});
const makeFhevm = () =>
  createFhevmClient({
    publicClient,
    chain: fhevmBscTestnet,
    options: { keyVerification: { chain: fhevmSepolia, client: sepoliaClient } },
  });
let fhevm = makeFhevm();

if (handle.toLowerCase() === ZERO_HANDLE) {
  console.log('Encrypting salary amount via Zama relayer...');
  let encryptedValue, inputProof;
  for (let i = 0; ; i++) {
    try {
      fhevm = makeFhevm();
      ({ encryptedValue, inputProof } = await fhevm.encryptValue({
        value: { type: 'uint64', value: AMOUNT },
        contractAddress,
        userAddress: employer.address,
      }));
      break;
    } catch (e) {
      console.log(`retry encrypt ${i + 1}: ${e.shortMessage || e.message}`);
      if (i >= 7) throw e;
      await sleep(5000);
    }
  }
  console.log(`encryptedHandle=${encryptedValue.handle ?? encryptedValue} proofBytes=${(inputProof.length - 2) / 2}`);
  const encryptedHandle = encryptedValue.handle ?? encryptedValue;

  await sleep(1500);
  const gasPrice = await withRetry('gasPrice', () => publicClient.getGasPrice());
  if (gasPrice > MAX_GAS_PRICE) process.exit(2);
  await sleep(1500);
  const gas = await withRetry('estimateGas', () =>
    publicClient.estimateContractGas({
      address: contractAddress,
      abi: artifact.abi,
      functionName: 'paySalary',
      args: [employee.address, encryptedHandle, inputProof],
      account: employer.address,
    }),
  );
  const maxCost = gas * gasPrice;
  console.log(`estimatedGas=${gas} gasPriceGwei=${Number(gasPrice) / 1e9} maxCostTBNB=${formatEther(maxCost)}`);
  if (maxCost > MAX_COST_WEI) process.exit(2);
  await sleep(1500);
  const nonce = await withRetry('nonce', () =>
    publicClient.getTransactionCount({ address: employer.address, blockTag: 'latest' }),
  );
  const walletClient = createWalletClient({ account: employer, chain: viemBscTestnet, transport });
  const hash = await walletClient.writeContract({
    address: contractAddress,
    abi: artifact.abi,
    functionName: 'paySalary',
    args: [employee.address, encryptedHandle, inputProof],
    gas: (gas * 120n) / 100n,
    gasPrice,
    nonce,
  });
  console.log(`payTx=${hash}`);
  record = {
    ...record,
    contractAddress,
    employee: employee.address,
    chainId: 97,
    amount: AMOUNT.toString(),
    payTx: hash,
    status: 'broadcast',
  };
  save();
  const receipt = await withRetry('receipt', () => publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 }));
  record = {
    ...record,
    status: receipt.status,
    blockNumber: receipt.blockNumber.toString(),
    gasUsed: receipt.gasUsed.toString(),
    costTBNB: formatEther(receipt.gasUsed * receipt.effectiveGasPrice),
  };
  save();
  console.log(JSON.stringify(record, null, 2));
  if (receipt.status !== 'success') process.exit(1);
  await sleep(2000);
  handle = await withRetry('salaryBalanceOf-after', () =>
    publicClient.readContract({
      address: contractAddress,
      abi: artifact.abi,
      functionName: 'salaryBalanceOf',
      args: [employee.address],
    }),
  );
  console.log(`salaryHandle(after)=${handle}`);
  if (handle.toLowerCase() === ZERO_HANDLE) process.exit(1);
} else {
  console.log('Salary handle already exists; skipping pay tx (idempotent).');
}

// Decrypt as the employee (ACL holder) to prove end-to-end confidentiality flow.
// SDK passes account as a plain address, which makes viem delegate signing
// to the RPC node (eth_signTypedData_v4). Sign locally with the employee
// testnet key instead; the key never leaves this machine.
const employeeSigner = {
  signTypedData: ({ domain, types, primaryType, message }) =>
    employee.signTypedData({ domain, types, primaryType, message }),
};
let decrypted;
for (let i = 0; ; i++) {
  try {
    fhevm = makeFhevm();
    const transportKeyPair = await fhevm.generateTransportKeyPair();
    const now = Math.floor(Date.now() / 1000);
    const signedPermit = await fhevm.signLegacyDecryptionPermit({
      contractAddresses: [contractAddress],
      startTimestamp: now,
      durationSeconds: 86400,
      signerAddress: employee.address,
      signer: employeeSigner,
      transportKeyPair,
    });
    decrypted = await fhevm.decryptValue({
      encryptedValue: handle,
      contractAddress,
      transportKeyPair,
      signedPermit,
    });
    break;
  } catch (e) {
    console.log(`retry decrypt ${i + 1}: ${e.shortMessage || e.message}`);
    if (i >= 7) throw e;
    await sleep(5000);
  }
}
console.log(`decryptedAsEmployee=${JSON.stringify(decrypted, (k, v) => (typeof v === 'bigint' ? v.toString() : v))}`);
record = {
  ...record,
  contractAddress,
  employee: employee.address,
  chainId: 97,
  salaryHandle: handle,
  decryptedValue: decrypted.value?.toString(),
  decryptedType: decrypted.type,
  verifiedAt: new Date().toISOString(),
};
save();
console.log('Wrote pay-salary-bsc-testnet.json');
if (decrypted.value?.toString() !== AMOUNT.toString()) {
  console.error('Decrypted value does not match paid amount.');
  process.exit(1);
}
