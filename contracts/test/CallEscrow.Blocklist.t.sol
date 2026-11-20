// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {CallEscrowTestBase} from "./CallEscrow.Base.t.sol";

/// @dev Blocklist model: the mock token reverts on any transfer TO a blocked address.
contract CallEscrowBlocklistTest is CallEscrowTestBase {
    bytes internal constant BLOCKED = bytes("ERC20: recipient blocked");

    // ---- blocked payee blocks only claim

    function test_BlockedPayee_ClaimReverts_StateUnchanged() public {
        bytes32 id = _openDefault();
        usdc.setBlocked(payee, true);
        bytes memory sig = _sig(payerKey, id, 3_000_000);

        vm.expectRevert(BLOCKED);
        escrow.claim(id, 3_000_000, sig);

        assertEq(_claimed(id), 0);
        assertEq(usdc.balanceOf(address(escrow)), BUDGET);
    }

    function test_BlockedPayee_PayerCanStillRecoverFunds_ViaFinalize() public {
        bytes32 id = _openDefault();
        usdc.setBlocked(payee, true);
        // finalize by payee pays only the payer
        vm.prank(payee);
        escrow.finalize(id);
        assertEq(usdc.balanceOf(payer), FUNDS);
        assertTrue(_closed(id));
    }

    function test_BlockedPayee_PayerCanStillRecoverFunds_ViaReclaim() public {
        bytes32 id = _openDefault();
        usdc.setBlocked(payee, true);
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.prank(payer);
        escrow.reclaim(id);
        assertEq(usdc.balanceOf(payer), FUNDS);
    }

    function test_BlockedPayee_PartialClaimBeforeBlock_RemainderStillRefundable() public {
        bytes32 id = _openDefault();
        _claim(id, 4_000_000);
        usdc.setBlocked(payee, true);
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.prank(payer);
        escrow.reclaim(id);
        assertEq(usdc.balanceOf(payer), FUNDS - 4_000_000);
        assertEq(usdc.balanceOf(payee), 4_000_000);
    }

    // ---- blocked payer blocks only finalize/reclaim refunds

    function test_BlockedPayer_ClaimStillPaysPayee() public {
        bytes32 id = _openDefault();
        usdc.setBlocked(payer, true);
        _claim(id, 5_000_000);
        assertEq(usdc.balanceOf(payee), 5_000_000);
        assertEq(_claimed(id), 5_000_000);
    }

    function test_BlockedPayer_FinalizeWithRefundReverts_ThenSucceedsAfterUnblock() public {
        bytes32 id = _openDefault();
        usdc.setBlocked(payer, true);

        vm.expectRevert(BLOCKED);
        vm.prank(payee);
        escrow.finalize(id);
        assertFalse(_closed(id));

        usdc.setBlocked(payer, false);
        vm.prank(payee);
        escrow.finalize(id);
        assertTrue(_closed(id));
        assertEq(usdc.balanceOf(payer), FUNDS);
    }

    function test_BlockedPayer_ReclaimReverts() public {
        bytes32 id = _openDefault();
        usdc.setBlocked(payer, true);
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.expectRevert(BLOCKED);
        vm.prank(payer);
        escrow.reclaim(id);
        assertFalse(_closed(id));
    }

    function test_BlockedPayer_FullyClaimed_FinalizeStillWorks_ZeroRefundNoTransfer() public {
        bytes32 id = _openDefault();
        _claim(id, BUDGET);
        usdc.setBlocked(payer, true);
        vm.prank(payee);
        escrow.finalize(id); // refund == 0 -> no transfer attempted
        assertTrue(_closed(id));
    }

    function test_BlockedPayer_PayeeStillGetsPaidAfterFailedFinalize() public {
        bytes32 id = _openDefault();
        usdc.setBlocked(payer, true);
        vm.expectRevert(BLOCKED);
        vm.prank(payee);
        escrow.finalize(id);
        _claim(id, 2_000_000);
        assertEq(usdc.balanceOf(payee), 2_000_000);
    }
}
