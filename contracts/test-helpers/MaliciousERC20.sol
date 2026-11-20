// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IEscrowLike {
    function openSession(bytes32 salt, address payee, uint256 budget, uint64 expiry) external returns (bytes32);
    function reclaim(bytes32 id) external;
}

/// @dev Test-only malicious ERC-20 with 6 decimals. When armed it calls back into the
/// caller (the escrow) with a prepared payload from INSIDE transfer or transferFrom,
/// before moving balances, and records whether the re-entrant call reverted and why.
/// It is also an ERC-1271 wallet that accepts every signature, so it can act as a
/// session payer (the re-entrant payer/settler paths are then authorised, leaving the
/// reentrancy guard as the only thing that can reject them).
/// No immutables / constructor state is relied upon, so it survives vm.etch.
contract MaliciousERC20 {
    enum Hook {
        None,
        OnTransfer,
        OnTransferFrom
    }

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    Hook public hook;
    bytes public payload;
    bool public fired;
    bool public reentrySucceeded;
    bytes public errData;

    function decimals() external pure returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function arm(Hook h, bytes calldata data) external {
        hook = h;
        payload = data;
        fired = false;
        reentrySucceeded = false;
        delete errData;
    }

    function errSelector() external view returns (bytes4 sel) {
        bytes memory d = errData;
        if (d.length >= 4) {
            assembly {
                sel := mload(add(d, 32))
            }
        }
    }

    function _fire(Hook which) internal {
        if (hook != which) return;
        hook = Hook.None; // one shot
        fired = true;
        (bool ok, bytes memory ret) = msg.sender.call(payload);
        reentrySucceeded = ok;
        if (!ok) errData = ret;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _fire(Hook.OnTransfer);
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        _fire(Hook.OnTransferFrom);
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - amount;
        _move(from, to, amount);
        return true;
    }

    function _move(address from, address to, uint256 amount) internal {
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }

    // ---- act as a session payer ----

    function openAs(address escrowAddr, bytes32 salt, address payee, uint256 budget, uint64 expiry)
        external
        returns (bytes32)
    {
        allowance[address(this)][escrowAddr] = type(uint256).max;
        return IEscrowLike(escrowAddr).openSession(salt, payee, budget, expiry);
    }

    function callReclaim(address escrowAddr, bytes32 id) external {
        IEscrowLike(escrowAddr).reclaim(id);
    }

    function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) {
        return 0x1626ba7e;
    }
}
