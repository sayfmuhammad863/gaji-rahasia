// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title GajiRahasia — confidential payroll ledger for BNB Chain
/// @notice The employer records salary amounts as encrypted euint64 values.
///         On-chain observers see only ciphertext handles; the employer and
///         the receiving employee are the only accounts granted ACL access
///         to decrypt each employee's accumulated salary balance.
/// @dev Minimal hackathon MVP: this is an encrypted payroll *ledger*.
///      Settlement in a confidential token (e.g. cUSDT) is the next layer;
///      no real funds move through this contract.
contract GajiRahasia is ZamaBscConfig {
    address public immutable employer;

    mapping(address => euint64) private _salaryBalance;
    mapping(address => bool) public isEmployee;
    /// @notice Selective disclosure: optional auditor per employee, granted
    ///         by the employer (e.g. tax/compliance review of one employee).
    mapping(address => address) public auditorOf;
    address[] public employees;

    event EmployeeRegistered(address indexed employee);
    event SalaryPaid(address indexed employee);
    event AuditorGranted(address indexed employee, address indexed auditor);
    event AuditorRevoked(address indexed employee, address indexed auditor);

    error NotEmployer();
    error ZeroAddress();
    error LengthMismatch();
    error EmptyBatch();
    error BatchTooLarge();

    /// @notice Cap per batch transaction so one payroll run stays within
    ///         predictable gas; larger rosters split into several batches.
    uint256 public constant MAX_BATCH = 50;

    constructor() {
        employer = msg.sender;
    }

    modifier onlyEmployer() {
        if (msg.sender != employer) revert NotEmployer();
        _;
    }

    /// @notice Register an employee so they appear in the payroll roster.
    function registerEmployee(address employee) external onlyEmployer {
        if (employee == address(0)) revert ZeroAddress();
        if (!isEmployee[employee]) {
            isEmployee[employee] = true;
            employees.push(employee);
            emit EmployeeRegistered(employee);
        }
    }

    /// @notice Pay an encrypted salary amount to an employee.
    /// @param employee recipient whose encrypted balance increases
    /// @param inputAmount encrypted amount (bound to employer + this contract)
    /// @param inputProof ZK proof for the encrypted input
    function paySalary(address employee, externalEuint64 inputAmount, bytes calldata inputProof)
        external
        onlyEmployer
    {
        _pay(employee, inputAmount, inputProof);
    }

    /// @notice Pay many employees in one transaction (one payroll run).
    /// @dev Each amount is its own encrypted input + proof, so salaries
    ///      stay individually encrypted and ACL-isolated per employee.
    function payBatch(
        address[] calldata employees_,
        externalEuint64[] calldata inputAmounts,
        bytes[] calldata inputProofs
    ) external onlyEmployer {
        uint256 count = employees_.length;
        if (count == 0) revert EmptyBatch();
        if (count > MAX_BATCH) revert BatchTooLarge();
        if (inputAmounts.length != count || inputProofs.length != count) {
            revert LengthMismatch();
        }
        for (uint256 i = 0; i < count; i++) {
            _pay(employees_[i], inputAmounts[i], inputProofs[i]);
        }
    }

    function _pay(address employee, externalEuint64 inputAmount, bytes calldata inputProof) internal {
        if (employee == address(0)) revert ZeroAddress();
        if (!isEmployee[employee]) {
            isEmployee[employee] = true;
            employees.push(employee);
            emit EmployeeRegistered(employee);
        }

        euint64 amount = FHE.fromExternal(inputAmount, inputProof);
        euint64 updated = FHE.add(_salaryBalance[employee], amount);
        _salaryBalance[employee] = updated;

        // ACL: contract keeps using it, only employer + that employee can
        // decrypt, plus the employee's auditor if one was granted.
        FHE.allowThis(updated);
        FHE.allow(updated, employer);
        FHE.allow(updated, employee);
        address auditor = auditorOf[employee];
        if (auditor != address(0)) {
            FHE.allow(updated, auditor);
        }

        emit SalaryPaid(employee);
    }

    /// @notice Grant an auditor decrypt access to one employee's balance
    ///         (current handle and future payments while granted).
    /// @dev Selective disclosure: the auditor sees only this employee,
    ///      never the whole roster.
    function grantAuditor(address employee, address auditor) external onlyEmployer {
        if (employee == address(0) || auditor == address(0)) revert ZeroAddress();
        auditorOf[employee] = auditor;
        euint64 balance = _salaryBalance[employee];
        if (FHE.isInitialized(balance)) {
            FHE.allow(balance, auditor);
        }
        emit AuditorGranted(employee, auditor);
    }

    /// @notice Stop granting the auditor access to future payment handles.
    /// @dev FHE ACL grants on already-issued handles cannot be revoked;
    ///      revocation applies to balances created by later payments.
    function revokeAuditor(address employee) external onlyEmployer {
        address auditor = auditorOf[employee];
        if (auditor != address(0)) {
            delete auditorOf[employee];
            emit AuditorRevoked(employee, auditor);
        }
    }

    /// @notice Encrypted salary-balance handle for an employee.
    /// @dev Returning the handle is safe: decryption requires ACL access.
    function salaryBalanceOf(address employee) external view returns (euint64) {
        return _salaryBalance[employee];
    }

    function employeeCount() external view returns (uint256) {
        return employees.length;
    }
}
