// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {CallEscrowTestBase} from "./CallEscrow.Base.t.sol";
import {CallEscrow} from "../CallEscrow.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";
import {Mock1271Wallet} from "../test-helpers/Mock1271Wallet.sol";

contract CallEscrowHappyTest is CallEscrowTestBase {
    // ---------------------------------------------------------------- constants / constructor

    function test_Constants() public view {
        assertEq(address(escrow.USDC()), 0x3600000000000000000000000000000000000000);
        assertEq(escrow.GRACE(), 3600);
        assertEq(escrow.MAX_DURATION(), 7200);
        assertEq(escrow.MAX_BUDGET(), 50_000_000);
        assertEq(escrow.MIN_BUDGET(), 1_000_000);
        assertEq(escrow.VOUCHER_TYPEHASH(), keccak256("Voucher(bytes32 sessionId,uint256 cumulativeAmount)"));
    }

    function test_Constructor_SucceedsWithSixDecimals() public {
        CallEscrow e = new CallEscrow();
        assertEq(address(e.USDC()), USDC_ADDR);
    }

    function test_Constructor_RevertsWithEighteenDecimals() public {
        _etchUsdc(18);
        vm.expectRevert(CallEscrow.InvalidTokenDecimals.selector);
        new CallEscrow();
    }

    function test_VoucherDigest_MatchesIndependentEip712() public view {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("CallEscrow"),
                keccak256("1"),
                block.chainid,
                address(escrow)
            )
        );
        bytes32 id = keccak256("any");
        bytes32 structHash = keccak256(
            abi.encode(keccak256("Voucher(bytes32 sessionId,uint256 cumulativeAmount)"), id, uint256(123))
        );
        assertEq(escrow.voucherDigest(id, 123), keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
    }

    // ---------------------------------------------------------------- openSession

    function test_OpenSession_StoresSessionPullsBudgetAndEmits() public {
        uint64 expiry = _expiry();
        bytes32 expectedId = keccak256(abi.encode(payer, SALT));

        vm.expectEmit(true, true, true, true, address(escrow));
        emit CallEscrow.SessionOpened(expectedId, payer, payee, BUDGET, expiry);
        bytes32 id = _open(payer, SALT, payee, BUDGET, expiry);

        assertEq(id, expectedId);
        (address p, address pe, uint256 b, uint256 c, uint64 e, bool cl) = escrow.sessions(id);
        assertEq(p, payer);
        assertEq(pe, payee);
        assertEq(b, BUDGET);
        assertEq(c, 0);
        assertEq(e, expiry);
        assertFalse(cl);
        assertEq(usdc.balanceOf(address(escrow)), BUDGET);
        assertEq(usdc.balanceOf(payer), FUNDS - BUDGET);
    }

    function test_OpenSession_IdBoundToPayer_NoSquatting() public {
        // payer2 grabs the same salt first; payer can still open with it, with a different id.
        bytes32 id2 = _open(payer2, SALT, payee, BUDGET, _expiry());
        bytes32 id1 = _open(payer, SALT, payee, BUDGET, _expiry());
        assertTrue(id1 != id2);
        assertEq(id1, _idOf(payer, SALT));
        assertEq(id2, _idOf(payer2, SALT));
        (address p1,,,,,) = escrow.sessions(id1);
        (address p2,,,,,) = escrow.sessions(id2);
        assertEq(p1, payer);
        assertEq(p2, payer2);
    }

    function test_OpenSession_AcceptsExactMinAndMaxBudget() public {
        _open(payer, bytes32(uint256(1)), payee, 1_000_000, _expiry());
        _open(payer, bytes32(uint256(2)), payee, 50_000_000, _expiry());
        assertEq(usdc.balanceOf(address(escrow)), 51_000_000);
    }

    function test_OpenSession_AcceptsExpiryBoundaries() public {
        _open(payer, bytes32(uint256(1)), payee, BUDGET, uint64(block.timestamp + 1));
        _open(payer, bytes32(uint256(2)), payee, BUDGET, uint64(block.timestamp + 7200));
    }

    function test_OpenSession_ContractWalletPayer() public {
        (address walletOwner,) = makeAddrAndKey("walletOwner");
        Mock1271Wallet w = new Mock1271Wallet(walletOwner);
        usdc.mint(address(w), FUNDS);
        vm.prank(walletOwner);
        w.exec(USDC_ADDR, abi.encodeCall(MockERC20.approve, (address(escrow), type(uint256).max)));
        bytes32 id = _open(address(w), SALT, payee, BUDGET, _expiry());
        (address p,,,,,) = escrow.sessions(id);
        assertEq(p, address(w));
    }

    // ---------------------------------------------------------------- claim

    function test_Claim_StrangerSubmits_PaysOnlyPayee_AndEmits() public {
        bytes32 id = _openDefault();
        bytes memory sig = _sig(payerKey, id, 3_000_000);

        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.Claimed(id, 3_000_000, 3_000_000);
        vm.prank(stranger);
        escrow.claim(id, 3_000_000, sig);

        assertEq(usdc.balanceOf(payee), 3_000_000);
        assertEq(usdc.balanceOf(stranger), 0);
        assertEq(usdc.balanceOf(payer), FUNDS - BUDGET);
        assertEq(usdc.balanceOf(address(escrow)), BUDGET - 3_000_000);
        assertEq(_claimed(id), 3_000_000);
    }

    function test_Claim_Cumulative_PaysDeltaEachTime() public {
        bytes32 id = _openDefault();
        _claim(id, 2_000_000);

        bytes memory sig = _sig(payerKey, id, 5_000_000);
        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.Claimed(id, 3_000_000, 5_000_000);
        escrow.claim(id, 5_000_000, sig);

        assertEq(usdc.balanceOf(payee), 5_000_000);
        assertEq(_claimed(id), 5_000_000);
    }

    function test_Claim_NeverClosesSession_EvenWhenFullBudgetClaimed() public {
        bytes32 id = _openDefault();
        _claim(id, 1);
        assertFalse(_closed(id));
        _claim(id, BUDGET);
        assertFalse(_closed(id));
        assertEq(usdc.balanceOf(payee), BUDGET);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_Claim_AfterExpiry_WithinGrace_Succeeds() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + 1);
        _claim(id, 1_000_000);
        assertEq(usdc.balanceOf(payee), 1_000_000);
    }

    function test_Claim_AtExactlyExpiryPlusGrace_Succeeds() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + escrow.GRACE());
        _claim(id, 1_000_000);
        assertEq(usdc.balanceOf(payee), 1_000_000);
    }

    function test_Claim_ContractWalletPayer_Erc1271() public {
        (address walletOwner, uint256 walletOwnerKey) = makeAddrAndKey("walletOwner");
        Mock1271Wallet w = new Mock1271Wallet(walletOwner);
        usdc.mint(address(w), FUNDS);
        vm.prank(walletOwner);
        w.exec(USDC_ADDR, abi.encodeCall(MockERC20.approve, (address(escrow), type(uint256).max)));
        bytes32 id = _open(address(w), SALT, payee, BUDGET, _expiry());

        bytes memory sig = _sig(walletOwnerKey, id, 4_000_000);
        vm.prank(stranger);
        escrow.claim(id, 4_000_000, sig);
        assertEq(usdc.balanceOf(payee), 4_000_000);
    }

    // ---------------------------------------------------------------- finalize

    function test_Finalize_ByPayee_RefundsUnclaimed_AndEmits() public {
        bytes32 id = _openDefault();
        _claim(id, 4_000_000);

        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.Finalized(id, BUDGET - 4_000_000);
        vm.prank(payee);
        escrow.finalize(id);

        assertTrue(_closed(id));
        assertEq(usdc.balanceOf(payer), FUNDS - 4_000_000);
        assertEq(usdc.balanceOf(payee), 4_000_000);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_Finalize_NothingClaimed_FullRefund() public {
        bytes32 id = _openDefault();
        vm.prank(payee);
        escrow.finalize(id);
        assertEq(usdc.balanceOf(payer), FUNDS);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_Finalize_BySettler() public {
        bytes32 id = _openDefault();
        vm.prank(payee);
        escrow.setSettler(settler);

        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.Finalized(id, BUDGET);
        vm.prank(settler);
        escrow.finalize(id);
        assertTrue(_closed(id));
        assertEq(usdc.balanceOf(payer), FUNDS);
    }

    function test_Finalize_FullyClaimed_ZeroRefund() public {
        bytes32 id = _openDefault();
        _claim(id, BUDGET);
        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.Finalized(id, 0);
        vm.prank(payee);
        escrow.finalize(id);
        assertTrue(_closed(id));
        assertEq(usdc.balanceOf(payer), FUNDS - BUDGET);
    }

    // ---------------------------------------------------------------- reclaim

    function test_Reclaim_AtExpiryPlusGracePlusOne_RefundsRemainder_AndEmits() public {
        bytes32 id = _openDefault();
        _claim(id, 6_000_000);
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);

        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.Reclaimed(id, 4_000_000);
        vm.prank(payer);
        escrow.reclaim(id);

        assertTrue(_closed(id));
        assertEq(usdc.balanceOf(payer), FUNDS - 6_000_000);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function test_Reclaim_NothingClaimed_FullRefund() public {
        bytes32 id = _openDefault();
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.prank(payer);
        escrow.reclaim(id);
        assertEq(usdc.balanceOf(payer), FUNDS);
    }

    // ---------------------------------------------------------------- setSettler

    function test_SetSettler_Set_Replace_Clear_WithEvents() public {
        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.SettlerSet(payee, settler);
        vm.prank(payee);
        escrow.setSettler(settler);
        assertEq(escrow.settlerOf(payee), settler);

        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.SettlerSet(payee, stranger);
        vm.prank(payee);
        escrow.setSettler(stranger);
        assertEq(escrow.settlerOf(payee), stranger);

        vm.expectEmit(true, false, false, true, address(escrow));
        emit CallEscrow.SettlerSet(payee, address(0));
        vm.prank(payee);
        escrow.setSettler(address(0));
        assertEq(escrow.settlerOf(payee), address(0));
    }

    // ---------------------------------------------------------------- donation resistance

    function test_Donation_DoesNotChangeClaimFinalizeAccounting() public {
        bytes32 id = _openDefault();
        usdc.mint(stranger, 7_000_000);
        vm.prank(stranger);
        usdc.transfer(address(escrow), 7_000_000);

        _claim(id, 4_000_000);
        assertEq(usdc.balanceOf(payee), 4_000_000);
        assertEq(_claimed(id), 4_000_000);

        vm.prank(payee);
        escrow.finalize(id);
        // payer refunded exactly budget - claimed, donation stays in escrow
        assertEq(usdc.balanceOf(payer), FUNDS - 4_000_000);
        assertEq(usdc.balanceOf(address(escrow)), 7_000_000);
    }

    function test_Donation_DoesNotChangeReclaimRefund() public {
        bytes32 id = _openDefault();
        usdc.mint(address(escrow), 3_000_000); // direct donation
        vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
        vm.prank(payer);
        escrow.reclaim(id);
        assertEq(usdc.balanceOf(payer), FUNDS);
        assertEq(usdc.balanceOf(address(escrow)), 3_000_000);
    }

    function test_Donation_ClaimCannotExceedBudgetEvenIfEscrowHoldsMore() public {
        bytes32 id = _openDefault();
        usdc.mint(address(escrow), 5_000_000);
        bytes memory sig = _sig(payerKey, id, BUDGET + 1);
        vm.expectRevert(CallEscrow.InvalidCumulativeAmount.selector);
        escrow.claim(id, BUDGET + 1, sig);
    }
}
