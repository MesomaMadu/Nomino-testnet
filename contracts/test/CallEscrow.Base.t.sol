// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {CallEscrow} from "../CallEscrow.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";
import {Mock1271Wallet} from "../test-helpers/Mock1271Wallet.sol";

abstract contract CallEscrowTestBase is Test {
    address internal constant USDC_ADDR = 0x3600000000000000000000000000000000000000;

    CallEscrow internal escrow;
    MockERC20 internal usdc;

    address internal payer;
    uint256 internal payerKey;
    address internal payer2;
    uint256 internal payer2Key;
    address internal payee = makeAddr("payee");
    address internal settler = makeAddr("settler");
    address internal stranger = makeAddr("stranger");

    uint256 internal constant BUDGET = 10_000_000;
    uint256 internal constant FUNDS = 1_000_000_000;
    bytes32 internal constant SALT = keccak256("salt");

    function setUp() public virtual {
        vm.warp(1_000_000);
        _etchUsdc(6);
        escrow = new CallEscrow();

        (payer, payerKey) = makeAddrAndKey("payer");
        (payer2, payer2Key) = makeAddrAndKey("payer2");
        _fund(payer);
        _fund(payer2);
    }

    function _etchUsdc(uint8 decimals_) internal {
        MockERC20 impl = new MockERC20(decimals_);
        vm.etch(USDC_ADDR, address(impl).code);
        // On Arc the account at the USDC address may already hold chain state in low storage slots;
        // clear them so the mock's own storage starts empty (Arc Foundry loads that state).
        for (uint256 i; i < 8; ++i) vm.store(USDC_ADDR, bytes32(i), bytes32(0));
        usdc = MockERC20(USDC_ADDR);
    }

    function _fund(address who) internal {
        usdc.mint(who, FUNDS);
        vm.prank(who);
        usdc.approve(address(escrow), type(uint256).max);
    }

    function _expiry() internal view returns (uint64) {
        return uint64(block.timestamp + 3600);
    }

    function _open(address who, bytes32 salt, address to, uint256 budget, uint64 expiry)
        internal
        returns (bytes32 id)
    {
        vm.prank(who);
        id = escrow.openSession(salt, to, budget, expiry);
    }

    function _openDefault() internal returns (bytes32 id) {
        id = _open(payer, SALT, payee, BUDGET, _expiry());
    }

    function _idOf(address who, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(abi.encode(who, salt));
    }

    function _sig(uint256 pk, bytes32 id, uint256 cumulative) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, escrow.voucherDigest(id, cumulative));
        return abi.encodePacked(r, s, v);
    }

    /// @dev Stranger submits a voucher signed by the default payer.
    function _claim(bytes32 id, uint256 cumulative) internal {
        bytes memory sig = _sig(payerKey, id, cumulative);
        vm.prank(stranger);
        escrow.claim(id, cumulative, sig);
    }

    function _claimed(bytes32 id) internal view returns (uint256 c) {
        (,,, c,,) = escrow.sessions(id);
    }

    function _closed(bytes32 id) internal view returns (bool cl) {
        (,,,,, cl) = escrow.sessions(id);
    }

    function _expiryOf(bytes32 id) internal view returns (uint256 e) {
        (,,,, uint64 ex,) = escrow.sessions(id);
        e = ex;
    }
}
