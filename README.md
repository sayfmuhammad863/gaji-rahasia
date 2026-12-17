# GajiRahasia — Confidential Payroll on BNB Chain

GajiRahasia is a confidential payroll ledger built with the Zama Protocol
(FHEVM) for the BNB Privacy Hackathon (Zama track). Salary amounts are stored
on-chain as encrypted `euint64` values: public observers see only ciphertext
handles, while only the employer and the receiving employee are granted ACL
access to decrypt that employee's accumulated salary balance. The employer
can optionally grant one auditor per employee selective disclosure to that
employee's balance only (e.g. tax/compliance review), never the whole roster.

If salary amounts were public, the product would fail — confidentiality is
the feature, not an add-on.

## Status (honest)

- Contract + tests: done locally (see below).
- Demo UI: `demo/index.html` — a clearly labelled local simulation, **not**
  plus a read-only panel that reads the deployed BSC Testnet contract
  via raw `eth_call` (no wallet/signing).
- BSC Testnet deployment: **deployed 16 Dec 2026** on BSC Testnet
  (Chapel, chainId 97) at
  [`0x4a4812b65f950ef7e427db00fe64497047dd6c25`](https://testnet.bscscan.com/address/0x4a4812b65f950ef7e427db00fe64497047dd6c25),
  deploy tx
  [`0xeb7c5bb55285cccd55a0446b3f6473a80b096b8c9cb42503f984dbc2530bfa04`](https://testnet.bscscan.com/tx/0xeb7c5bb55285cccd55a0446b3f6473a80b096b8c9cb42503f984dbc2530bfa04)
  (block 148749205, cost 0.0001835802 tBNB, testnet only). `employer()`
  read-back verified on-chain. Record: `deployment-bsc-testnet.json`;
  deploy script: `scripts/deploy-bsc-testnet.mjs`. No real funds are used
  anywhere.
- On-chain testnet check: a demo employee
  (`0x657052e7c5Db29483dc4F007f60b9069f17fCa47`, testnet-only wallet) was
  registered on the deployed contract on 16 Dec 2026, tx
  [`0x81223e0659a17be22c0c2f5e43c1c58219b62e51a1c9fe15b19886f4708e56eb`](https://testnet.bscscan.com/tx/0x81223e0659a17be22c0c2f5e43c1c58219b62e51a1c9fe15b19886f4708e56eb)
  (block 148749726, cost 0.0000090069 tBNB); `isEmployee` read-back
  `true`, `employeeCount` 1. Record: `onchain-test-bsc-testnet.json`;
  script: `scripts/register-employee-bsc-testnet.mjs` (idempotent).
- Encrypted `paySalary` end-to-end on BSC Testnet: **proven 17 Dec 2026**.
  The employer paid an encrypted salary of 5000 (uint64) to the demo
  employee via the official `@fhevm/sdk` (Zama testnet relayer; FHE key
  verification against Ethereum Sepolia), tx
  [`0xc833655e5fba739f3f28907ec852b49b437ddd5259953ace2f41699fe234374c`](https://testnet.bscscan.com/tx/0xc833655e5fba739f3f28907ec852b49b437ddd5259953ace2f41699fe234374c)
  (block 148915616, gas 386083, cost 0.0000386083 tBNB). The public
  `salaryBalanceOf` handle is
  `0x3397eb899920e96482597ad6747f260ae3b6b8dc0eff00000000000000610500`;
  decrypting as the employee (ACL holder, locally signed EIP-712 permit)
  returned exactly **5000**. Record: `pay-salary-bsc-testnet.json`;
  script: `scripts/pay-salary-bsc-testnet.mjs` (idempotent).
- This is an encrypted payroll _ledger_ MVP. Settlement in a confidential
  token (e.g. cUSDT) is the next layer; no real funds move through this
  contract.

## How it works

`contracts/GajiRahasia.sol` (inherits `ZamaBscConfig`, so it targets BNB
Smart Chain mainnet 56, BSC Testnet 97, and local 31337):

- `registerEmployee(address)` — employer-only roster registration.
- `paySalary(address, externalEuint64, bytes)` — employer pays an encrypted
  amount; the contract adds it to the employee's encrypted balance with
  `FHE.add` and grants ACL access only to the contract, the employer, and
  that employee (`FHE.allowThis` / `FHE.allow`).
- `payBatch(address[], externalEuint64[], bytes[])` — one payroll run in a
  single transaction (max 50 employees per batch); each amount is its own
  encrypted input, so salaries stay individually ACL-isolated.
- `salaryBalanceOf(address)` — returns the encrypted handle. Returning the
  handle is safe: decryption requires ACL access.
- `grantAuditor(employee, auditor)` / `revokeAuditor(employee)` —
  employer-only selective disclosure: the auditor can decrypt that one
  employee's current and future balances while granted. Revocation stops
  future grants (FHE ACL on already-issued handles cannot be revoked).
- Events (`EmployeeRegistered`, `SalaryPaid`) deliberately carry **no amount**.

### Encryption / decryption flow

```mermaid
sequenceDiagram
    participant E as Employer
    participant C as GajiRahasia (BSC)
    participant K as Employee (recipient)
    participant P as Public observer
    E->>E: Encrypt salary amount client-side (externalEuint64 + ZK proof)
    E->>C: paySalary(employee, encryptedAmount, inputProof)
    C->>C: FHE.fromExternal + FHE.add to encrypted balance
    C->>C: ACL grant: contract + employer + that employee only
    C-->>P: SalaryPaid(employee) event — no amount, handle only
    K->>C: salaryBalanceOf(employee) → ciphertext handle
    K->>K: Decrypt own balance via ACL (amount visible only to K + employer)
    P->>C: salaryBalanceOf(employee) → same handle
    P--xP: Decryption denied — no ACL access
```

### Who can see what

| Viewer                | Roster / payment events | Salary amount                       |
| --------------------- | ----------------------- | ----------------------------------- |
| Public observer       | Yes                     | No — handle only                    |
| Coworker (employee B) | Yes                     | No — denied for A's pay             |
| Employee (recipient)  | Yes                     | Own accumulated balance             |
| Employer              | Yes                     | Each employee's balance             |
| Granted auditor       | Yes                     | Only the granted employee's balance |

Every "No" row above is covered by an automated test (outsider denied,
coworker isolation, non-employer payment rejected).

## Tests

```bash
npm install
npm test
```

13 tests passing: 3 from the upstream template's `FHECounter`, plus 10 for
GajiRahasia — employee decrypts own salary (5000), accumulation
(5000 + 2500 = 7500), non-employer payment rejected, an outsider is
denied decryption of an employee's salary, an employee cannot decrypt a
coworker's salary, zero-address registration is rejected without
duplicating the roster, a granted auditor can decrypt only the granted
employee (selective disclosure), and revoking an auditor stops access to
balances created by later payments, `payBatch` paying several employees
in one transaction with per-employee ACL isolation, and `payBatch`
rejecting empty/mismatched/non-employer calls.

## Deploy to BSC Testnet (chainId 97)

Requires testnet tBNB from the official faucet (see
<https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/>) and a
testnet-only key in the Hardhat keystore — never a key holding real funds:

```bash
npx hardhat keystore set BSC_TESTNET_PRIVATE_KEY
npm run deploy:gaji:bsc-testnet
```

The same Ignition module was dry-run locally (`npm run deploy:gaji:local`,
in-process Hardhat network) and deployed successfully. That local address
is ephemeral and is not a testnet deployment.

## Built on

Official template: [zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template)
(Hardhat 3, `@fhevm/solidity` ^0.14.9, Node >= 22.23.4). Docs:
<https://docs.zama.org/protocol>.

## License

[BSD-3-Clause-Clear](LICENSE) (template license); `GajiRahasia.sol` is MIT.
