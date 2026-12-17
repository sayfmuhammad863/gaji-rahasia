import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

void describe('GajiRahasia', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [employer, employee, outsider, coworker, auditor] = await viem.getWalletClients();

  async function deployAndPay(amount: bigint) {
    const payroll = await viem.deployContract('GajiRahasia');
    const encrypted = await fhevm.helpers.encryptUint64({
      value: amount,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    await payroll.write.paySalary([
      employee.account.address,
      encrypted.externalEuint64,
      encrypted.inputProof,
    ]);
    return payroll;
  }

  void it('employee can decrypt own salary, amount stays encrypted on-chain', async function () {
    const payroll = await deployAndPay(5_000n);
    const handle = await payroll.read.salaryBalanceOf([employee.account.address]);
    const clear = await fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress: payroll.address,
      userAddress: employee.account.address,
    });
    assert.equal(clear, 5_000n);
    assert.equal(await payroll.read.employeeCount(), 1n);
  });

  void it('salaries accumulate across payments', async function () {
    const payroll = await deployAndPay(5_000n);
    const encrypted = await fhevm.helpers.encryptUint64({
      value: 2_500n,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    await payroll.write.paySalary([
      employee.account.address,
      encrypted.externalEuint64,
      encrypted.inputProof,
    ]);
    const handle = await payroll.read.salaryBalanceOf([employee.account.address]);
    const clear = await fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    assert.equal(clear, 7_500n);
  });

  void it('outsider cannot decrypt an employee salary', async function () {
    const payroll = await deployAndPay(5_000n);
    const handle = await payroll.read.salaryBalanceOf([employee.account.address]);
    await assert.rejects(
      fhevm.helpers.decryptUint64({
        euint64: handle,
        contractAddress: payroll.address,
        userAddress: outsider.account.address,
      }),
    );
  });

  void it('an employee cannot decrypt a coworker salary', async function () {
    const payroll = await deployAndPay(5_000n);
    const encrypted = await fhevm.helpers.encryptUint64({
      value: 9_000n,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    await payroll.write.paySalary([
      coworker.account.address,
      encrypted.externalEuint64,
      encrypted.inputProof,
    ]);
    const coworkerHandle = await payroll.read.salaryBalanceOf([coworker.account.address]);
    // Employee has ACL on own balance only, not on the coworker's.
    await assert.rejects(
      fhevm.helpers.decryptUint64({
        euint64: coworkerHandle,
        contractAddress: payroll.address,
        userAddress: employee.account.address,
      }),
    );
    const clear = await fhevm.helpers.decryptUint64({
      euint64: coworkerHandle,
      contractAddress: payroll.address,
      userAddress: coworker.account.address,
    });
    assert.equal(clear, 9_000n);
    assert.equal(await payroll.read.employeeCount(), 2n);
  });

  void it('zero address is rejected and duplicate registration does not duplicate roster', async function () {
    const payroll = await viem.deployContract('GajiRahasia');
    await assert.rejects(
      payroll.write.registerEmployee(['0x0000000000000000000000000000000000000000']),
    );
    await payroll.write.registerEmployee([employee.account.address]);
    await payroll.write.registerEmployee([employee.account.address]);
    assert.equal(await payroll.read.employeeCount(), 1n);
  });

  void it('granted auditor can decrypt only that employee (selective disclosure)', async function () {
    const payroll = await deployAndPay(5_000n);
    // Coworker also gets paid; auditor is granted for employee only.
    const encrypted = await fhevm.helpers.encryptUint64({
      value: 9_000n,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    await payroll.write.paySalary([
      coworker.account.address,
      encrypted.externalEuint64,
      encrypted.inputProof,
    ]);
    await payroll.write.grantAuditor([employee.account.address, auditor.account.address]);
    const handle = await payroll.read.salaryBalanceOf([employee.account.address]);
    const clear = await fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress: payroll.address,
      userAddress: auditor.account.address,
    });
    assert.equal(clear, 5_000n);
    const coworkerHandle = await payroll.read.salaryBalanceOf([coworker.account.address]);
    await assert.rejects(
      fhevm.helpers.decryptUint64({
        euint64: coworkerHandle,
        contractAddress: payroll.address,
        userAddress: auditor.account.address,
      }),
    );
    // Non-employer cannot grant an auditor.
    await assert.rejects(
      payroll.write.grantAuditor([coworker.account.address, outsider.account.address], {
        account: outsider.account,
      }),
    );
  });

  void it('auditor granted before payment can decrypt later payments; revoke stops future grants', async function () {
    const payroll = await viem.deployContract('GajiRahasia');
    await payroll.write.grantAuditor([employee.account.address, auditor.account.address]);
    const encrypted = await fhevm.helpers.encryptUint64({
      value: 3_000n,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    await payroll.write.paySalary([
      employee.account.address,
      encrypted.externalEuint64,
      encrypted.inputProof,
    ]);
    let handle = await payroll.read.salaryBalanceOf([employee.account.address]);
    assert.equal(
      await fhevm.helpers.decryptUint64({
        euint64: handle,
        contractAddress: payroll.address,
        userAddress: auditor.account.address,
      }),
      3_000n,
    );
    await payroll.write.revokeAuditor([employee.account.address]);
    assert.equal(
      await payroll.read.auditorOf([employee.account.address]),
      '0x0000000000000000000000000000000000000000',
    );
    const encrypted2 = await fhevm.helpers.encryptUint64({
      value: 1_000n,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    await payroll.write.paySalary([
      employee.account.address,
      encrypted2.externalEuint64,
      encrypted2.inputProof,
    ]);
    handle = await payroll.read.salaryBalanceOf([employee.account.address]);
    // New balance handle was not granted to the revoked auditor.
    await assert.rejects(
      fhevm.helpers.decryptUint64({
        euint64: handle,
        contractAddress: payroll.address,
        userAddress: auditor.account.address,
      }),
    );
  });

  void it('payBatch pays many employees in one tx, each amount ACL-isolated', async function () {
    const payroll = await viem.deployContract('GajiRahasia');
    const enc = (value: bigint) =>
      fhevm.helpers.encryptUint64({
        value,
        contractAddress: payroll.address,
        userAddress: employer.account.address,
      });
    const [a, b] = await Promise.all([enc(5_000n), enc(7_250n)]);
    await payroll.write.payBatch([
      [employee.account.address, coworker.account.address],
      [a.externalEuint64, b.externalEuint64],
      [a.inputProof, b.inputProof],
    ]);
    assert.equal(await payroll.read.employeeCount(), 2n);
    const clearOf = async (who: typeof employee) =>
      fhevm.helpers.decryptUint64({
        euint64: await payroll.read.salaryBalanceOf([who.account.address]),
        contractAddress: payroll.address,
        userAddress: who.account.address,
      });
    assert.equal(await clearOf(employee), 5_000n);
    assert.equal(await clearOf(coworker), 7_250n);
    // Batch payment does not leak across employees.
    await assert.rejects(
      fhevm.helpers.decryptUint64({
        euint64: await payroll.read.salaryBalanceOf([coworker.account.address]),
        contractAddress: payroll.address,
        userAddress: employee.account.address,
      }),
    );
  });

  void it('payBatch rejects empty, mismatched, and non-employer calls', async function () {
    const payroll = await viem.deployContract('GajiRahasia');
    await assert.rejects(payroll.write.payBatch([[], [], []]));
    const encrypted = await fhevm.helpers.encryptUint64({
      value: 1n,
      contractAddress: payroll.address,
      userAddress: employer.account.address,
    });
    await assert.rejects(
      payroll.write.payBatch([
        [employee.account.address, coworker.account.address],
        [encrypted.externalEuint64],
        [encrypted.inputProof, encrypted.inputProof],
      ]),
    );
    await assert.rejects(
      payroll.write.payBatch(
        [[employee.account.address], [encrypted.externalEuint64], [encrypted.inputProof]],
        { account: outsider.account },
      ),
    );
    assert.equal(await payroll.read.employeeCount(), 0n);
  });

  void it('non-employer cannot pay salary', async function () {
    const payroll = await viem.deployContract('GajiRahasia');
    const encrypted = await fhevm.helpers.encryptUint64({
      value: 1n,
      contractAddress: payroll.address,
      userAddress: outsider.account.address,
    });
    await assert.rejects(
      payroll.write.paySalary(
        [employee.account.address, encrypted.externalEuint64, encrypted.inputProof],
        { account: outsider.account },
      ),
    );
  });
});
