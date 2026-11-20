// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {CallEscrowTestBase} from "./CallEscrow.Base.t.sol";
import {CallEscrow} from "../CallEscrow.sol";

contract CallEscrowRevertTest is CallEscrowTestBase {
    // NOTE: signatures are always computed BEFORE vm.expectRevert, since _sig makes an external call.

    // ---------------------------------------------------------------- openSession

    function test_RevertOpen_Duplicate() public {
        _openDefault();
        uint64 ex = _expiry();
        vm.expectRevert(CallEscrow.SessionAlreadyExists.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, BUDGET, ex);
    }

    function test_RevertOpen_ZeroPayee() public {
        uint64 ex = _expiry();
        vm.expectRevert(CallEscrow.InvalidPayee.selector);
        vm.prank(payer);
        escrow.openSession(SALT, address(0), BUDGET, ex);
    }

    function test_RevertOpen_PayeeIsPayer() public {
        uint64 ex = _expiry();
        vm.expectRevert(CallEscrow.InvalidPayee.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payer, BUDGET, ex);
    }

    function test_RevertOpen_BudgetBelowMin() public {
        uint64 ex = _expiry();
        vm.expectRevert(CallEscrow.InvalidBudget.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, 999_999, ex);
    }

    function test_RevertOpen_ZeroBudget() public {
        uint64 ex = _expiry();
        vm.expectRevert(CallEscrow.InvalidBudget.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, 0, ex);
    }

    function test_RevertOpen_BudgetAboveMax() public {
        uint64 ex = _expiry();
        vm.expectRevert(CallEscrow.InvalidBudget.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, 50_000_001, ex);
    }

    function test_RevertOpen_ExpiryEqualsNow() public {
        uint64 ex = uint64(block.timestamp);
        vm.expectRevert(CallEscrow.InvalidExpiry.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, BUDGET, ex);
    }

    function test_RevertOpen_ExpiryInPast() public {
        uint64 ex = uint64(block.timestamp - 1);
        vm.expectRevert(CallEscrow.InvalidExpiry.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, BUDGET, ex);
    }

    function test_RevertOpen_ExpiryZero() public {
        vm.expectRevert(CallEscrow.InvalidExpiry.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, BUDGET, 0);
    }

    function test_RevertOpen_ExpiryBeyondMaxDuration() public {
        uint64 ex = uint64(block.timestamp + 7201);
        vm.expectRevert(CallEscrow.InvalidExpiry.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, BUDGET, ex);
    }

    function test_RevertOpen_NoAllowance() public {
        address noApproval = makeAddr("noApproval");
        usdc.mint(noApproval, FUNDS);
        uint64 ex = _expiry();
        vm.expectRevert(bytes("ERC20: insufficient allowance"));
        vm.prank(noApproval);
        escrow.openSession(SALT, payee, BUDGET, ex);
    }

    function test_RevertOpen_FailedOpenLeavesNoSession() public {
        address noApproval = makeAddr("noApproval");
        usdc.mint(noApproval, FUNDS);
        uint64 ex = _expiry();
        vm.prank(noApproval);
        try escrow.openSession(SALT, payee, BUDGET, ex) {
            fail();
        } catch {}
        (address p,,,,,) = escrow.sessions(_idOf(noApproval, SALT));
        assertEq(p, address(0));
    }

    // ---------------------------------------------------------------- claim

    function test_RevertClaim_UnknownSession() public {
        bytes32 id = keccak256("nope");
        bytes memory sig = _sig(payerKey, id, 1);
        vm.expectRevert(CallEscrow.SessionNotFound.selector);
        escrow.claim(id, 1, sig);
    }

    function test_RevertClaim_ClosedByFinalize() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, 1_000_000);
        vm.prank(payee);
        escrow.finalize(id);
        vm.expectRevert(CallEscrow.SessionAlreadyClosed.selector);
        escrow.claim(id, 1_000_000, sig);
    }

    function test_RevertClaim_ClosedByReclaim() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, 1_000_000);
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.prank(payer);
        escrow.reclaim(id);
        vm.expectRevert(CallEscrow.SessionAlreadyClosed.selector);
        escrow.claim(id, 1_000_000, sig);
    }

    function test_RevertClaim_CumulativeAboveBudget() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, BUDGET + 1);
        vm.expectRevert(CallEscrow.InvalidCumulativeAmount.selector);
        escrow.claim(id, BUDGET + 1, sig);
    }

    function test_RevertClaim_ZeroCumulativeWhenNothingClaimed() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, 0);
        vm.expectRevert(CallEscrow.InvalidCumulativeAmount.selector);
        escrow.claim(id, 0, sig);
    }

    function test_RevertClaim_CumulativeEqualsClaimed() public {
        bytes32 id = _openDefault();
        _claim(id, 3_000_000);
        bytes memory sig = _sig(payerKey, id, 3_000_000);
        vm.expectRevert(CallEscrow.InvalidCumulativeAmount.selector);
        escrow.claim(id, 3_000_000, sig);
    }

    function test_RevertClaim_CumulativeBelowClaimed_ReplayPaysNothing() public {
        bytes32 id = _openDefault();
        bytes memory oldSig = _sig(payerKey, id, 2_000_000);
        _claim(id, 5_000_000);
        uint256 payeeBefore = usdc.balanceOf(payee);

        vm.expectRevert(CallEscrow.InvalidCumulativeAmount.selector);
        escrow.claim(id, 2_000_000, oldSig);

        assertEq(usdc.balanceOf(payee), payeeBefore);
        assertEq(_claimed(id), 5_000_000);
    }

    function test_RevertClaim_ReplayOfSameVoucherPaysOnce() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, 2_000_000);
        escrow.claim(id, 2_000_000, sig);
        vm.expectRevert(CallEscrow.InvalidCumulativeAmount.selector);
        escrow.claim(id, 2_000_000, sig);
        assertEq(usdc.balanceOf(payee), 2_000_000);
    }

    function test_RevertClaim_WrongSigner() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payer2Key, id, 1_000_000);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, 1_000_000, sig);
    }

    function test_RevertClaim_PayeeCannotSignOwnVoucher() public {
        (, uint256 payeeKey) = makeAddrAndKey("payee-signer");
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payeeKey, id, 1_000_000);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, 1_000_000, sig);
    }

    function test_RevertClaim_EmptyOrGarbageSignature() public {
        bytes32 id = _openDefault();
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, 1_000_000, "");
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, 1_000_000, new bytes(65));
    }

    function test_RevertClaim_VoucherForAnotherSession() public {
        bytes32 idA = _openDefault();
        bytes32 idB = _open(payer, keccak256("other"), payee, BUDGET, _expiry());
        bytes memory sigForA = _sig(payerKey, idA, 1_000_000);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(idB, 1_000_000, sigForA);
        // still valid for A
        escrow.claim(idA, 1_000_000, sigForA);
        assertEq(_claimed(idA), 1_000_000);
        assertEq(_claimed(idB), 0);
    }

    function test_RevertClaim_TamperedAmount() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, 1_000_000);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, 9_000_000, sig);
    }

    function test_RevertClaim_OneSecondAfterGrace() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, 1_000_000);
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.expectRevert(CallEscrow.ClaimWindowExpired.selector);
        escrow.claim(id, 1_000_000, sig);
    }

    function test_Claim_DoesNotAlterOtherPayersSession() public {
        bytes32 id1 = _openDefault();
        bytes32 id2 = _open(payer2, SALT, payee, BUDGET, _expiry());
        _claim(id1, 5_000_000);
        assertEq(_claimed(id2), 0);
        // payer's key cannot claim against payer2's session
        bytes memory sig = _sig(payerKey, id2, 1_000_000);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id2, 1_000_000, sig);
    }

    // ---------------------------------------------------------------- finalize

    function test_RevertFinalize_ByPayer() public {
        bytes32 id = _openDefault();
        vm.expectRevert(CallEscrow.NotPayeeOrSettler.selector);
        vm.prank(payer);
        escrow.finalize(id);
    }

    function test_RevertFinalize_ByStranger() public {
        bytes32 id = _openDefault();
        vm.expectRevert(CallEscrow.NotPayeeOrSettler.selector);
        vm.prank(stranger);
        escrow.finalize(id);
    }

    function test_RevertFinalize_StrangerCannotCloseRightAfterClaim() public {
        bytes32 id = _openDefault();
        _claim(id, 1_000_000);
        vm.expectRevert(CallEscrow.NotPayeeOrSettler.selector);
        vm.prank(stranger);
        escrow.finalize(id);
        assertFalse(_closed(id));
        // payee can still claim a higher voucher
        _claim(id, 2_000_000);
        assertEq(usdc.balanceOf(payee), 2_000_000);
    }

    function test_RevertFinalize_SettlerOfAnotherPayee() public {
        bytes32 id = _openDefault();
        vm.prank(stranger); // stranger registers settler for THEIR payee role, not ours
        escrow.setSettler(settler);
        vm.expectRevert(CallEscrow.NotPayeeOrSettler.selector);
        vm.prank(settler);
        escrow.finalize(id);
    }

    function test_RevertFinalize_Unknown() public {
        vm.expectRevert(CallEscrow.SessionNotFound.selector);
        vm.prank(payee);
        escrow.finalize(keccak256("nope"));
    }

    function test_RevertFinalize_Double() public {
        bytes32 id = _openDefault();
        vm.prank(payee);
        escrow.finalize(id);
        vm.expectRevert(CallEscrow.SessionAlreadyClosed.selector);
        vm.prank(payee);
        escrow.finalize(id);
    }

    function test_RevertFinalize_ClearedSettlerCannotFinalize() public {
        bytes32 id = _openDefault();
        vm.startPrank(payee);
        escrow.setSettler(settler);
        escrow.setSettler(address(0));
        vm.stopPrank();
        vm.expectRevert(CallEscrow.NotPayeeOrSettler.selector);
        vm.prank(settler);
        escrow.finalize(id);
    }

    function test_RevertFinalize_ReplacedSettlerCannotFinalize() public {
        bytes32 id = _openDefault();
        vm.startPrank(payee);
        escrow.setSettler(settler);
        escrow.setSettler(stranger);
        vm.stopPrank();
        vm.expectRevert(CallEscrow.NotPayeeOrSettler.selector);
        vm.prank(settler);
        escrow.finalize(id);
    }

    function test_RevertFinalize_ZeroAddressSettlerDoesNotAuthorizeAnyone() public {
        // settlerOf[payee] defaults to address(0); nobody can be address(0) so no bypass, strangers still revert.
        bytes32 id = _openDefault();
        assertEq(escrow.settlerOf(payee), address(0));
        vm.expectRevert(CallEscrow.NotPayeeOrSettler.selector);
        vm.prank(stranger);
        escrow.finalize(id);
    }

    // ---------------------------------------------------------------- reclaim

    function test_RevertReclaim_ByPayee() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.expectRevert(CallEscrow.NotPayer.selector);
        vm.prank(payee);
        escrow.reclaim(id);
    }

    function test_RevertReclaim_ByStranger() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.expectRevert(CallEscrow.NotPayer.selector);
        vm.prank(stranger);
        escrow.reclaim(id);
    }

    function test_RevertReclaim_AtExactlyExpiryPlusGrace() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + escrow.GRACE());
        vm.expectRevert(CallEscrow.GraceNotElapsed.selector);
        vm.prank(payer);
        escrow.reclaim(id);
    }

    function test_RevertReclaim_BeforeExpiry() public {
        bytes32 id = _openDefault();
        vm.expectRevert(CallEscrow.GraceNotElapsed.selector);
        vm.prank(payer);
        escrow.reclaim(id);
    }

    function test_RevertReclaim_Unknown() public {
        vm.expectRevert(CallEscrow.SessionNotFound.selector);
        vm.prank(payer);
        escrow.reclaim(keccak256("nope"));
    }

    function test_RevertReclaim_Double() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.startPrank(payer);
        escrow.reclaim(id);
        vm.expectRevert(CallEscrow.SessionAlreadyClosed.selector);
        escrow.reclaim(id);
        vm.stopPrank();
    }

    function test_RevertReclaim_AfterFinalize() public {
        bytes32 id = _openDefault();
        vm.prank(payee);
        escrow.finalize(id);
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.expectRevert(CallEscrow.SessionAlreadyClosed.selector);
        vm.prank(payer);
        escrow.reclaim(id);
    }

    function test_RevertFinalize_AfterReclaim() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.prank(payer);
        escrow.reclaim(id);
        vm.expectRevert(CallEscrow.SessionAlreadyClosed.selector);
        vm.prank(payee);
        escrow.finalize(id);
    }
}
