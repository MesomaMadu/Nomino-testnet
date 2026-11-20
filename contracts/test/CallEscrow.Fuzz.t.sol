// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {CallEscrowTestBase} from "./CallEscrow.Base.t.sol";
import {CallEscrow} from "../CallEscrow.sol";

contract CallEscrowFuzzTest is CallEscrowTestBase {
    function testFuzz_ClaimSequence_NeverExceedsBudget_AndPaidPlusRefundEqualsBudget(
        uint256 budget,
        uint256[8] memory steps,
        bool useReclaim
    ) public {
        budget = bound(budget, escrow.MIN_BUDGET(), escrow.MAX_BUDGET());
        bytes32 id = _open(payer, SALT, payee, budget, _expiry());

        uint256 paid;
        for (uint256 i; i < steps.length; ++i) {
            // roughly 1/8 of the draws exceed the budget to exercise the cap
            uint256 cum = steps[i] % (budget + budget / 8 + 1);
            bytes memory sig = _sig(payerKey, id, cum);
            if (cum > budget || cum <= paid) {
                vm.expectRevert(CallEscrow.InvalidCumulativeAmount.selector);
                vm.prank(stranger);
                escrow.claim(id, cum, sig);
            } else {
                vm.prank(stranger);
                escrow.claim(id, cum, sig);
                paid = cum;
            }
            assertEq(_claimed(id), paid);
            assertLe(paid, budget);
            assertEq(usdc.balanceOf(payee), paid);
        }

        uint256 payerBefore = usdc.balanceOf(payer);
        if (useReclaim) {
            vm.warp(_expiryOf(id) + escrow.GRACE() + 1);
            vm.prank(payer);
            escrow.reclaim(id);
        } else {
            vm.prank(payee);
            escrow.finalize(id);
        }
        uint256 refund = usdc.balanceOf(payer) - payerBefore;
        assertEq(paid + refund, budget);
        assertEq(usdc.balanceOf(payee), paid);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function testFuzz_BudgetWindow(uint256 budget) public {
        budget = bound(budget, 0, 100_000_000);
        uint64 ex = _expiry();
        bool ok = budget >= 1_000_000 && budget <= 50_000_000;
        if (!ok) vm.expectRevert(CallEscrow.InvalidBudget.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, budget, ex);
        if (ok) assertEq(usdc.balanceOf(address(escrow)), budget);
    }

    function testFuzz_ExpiryWindow(uint256 offset) public {
        // expiry = now - 100 .. now + 2*MAX_DURATION
        offset = bound(offset, 0, 100 + 2 * 7200);
        uint64 ex = uint64(block.timestamp - 100 + offset);
        bool ok = ex > block.timestamp && ex <= block.timestamp + 7200;
        if (!ok) vm.expectRevert(CallEscrow.InvalidExpiry.selector);
        vm.prank(payer);
        escrow.openSession(SALT, payee, BUDGET, ex);
    }

    function testFuzz_ClaimWindow_EndsAfterGrace(uint256 dt) public {
        bytes32 id = _openDefault();
        dt = bound(dt, 0, 2 * escrow.GRACE());
        bytes memory sig = _sig(payerKey, id, 1_000_000);
        vm.warp(_expiryOf(id) + dt);
        if (dt > escrow.GRACE()) vm.expectRevert(CallEscrow.ClaimWindowExpired.selector);
        escrow.claim(id, 1_000_000, sig);
    }

    function testFuzz_ReclaimWindow_StartsAfterGrace(uint256 dt) public {
        bytes32 id = _openDefault();
        dt = bound(dt, 0, 2 * escrow.GRACE());
        vm.warp(_expiryOf(id) + dt);
        if (dt <= escrow.GRACE()) vm.expectRevert(CallEscrow.GraceNotElapsed.selector);
        vm.prank(payer);
        escrow.reclaim(id);
    }

    function testFuzz_IdBoundToPayer(address who, bytes32 salt) public {
        vm.assume(who != address(0) && who != payee && who != address(escrow) && who.code.length == 0);
        vm.assume(who != USDC_ADDR && who != address(vm));
        _fund(who);
        bytes32 id = _open(who, salt, payee, BUDGET, _expiry());
        assertEq(id, keccak256(abi.encode(who, salt)));
        (address p,,,,,) = escrow.sessions(id);
        assertEq(p, who);
        assertTrue(id != _idOf(payer, salt) || who == payer);
    }

    function testFuzz_Donation_NeverChangesPayouts(uint256 donation, uint256 cum) public {
        donation = bound(donation, 0, 1e12);
        cum = bound(cum, 1, BUDGET);
        bytes32 id = _openDefault();
        usdc.mint(address(escrow), donation);
        _claim(id, cum);
        assertEq(usdc.balanceOf(payee), cum);
        vm.prank(payee);
        escrow.finalize(id);
        assertEq(usdc.balanceOf(payer), FUNDS - cum);
        assertEq(usdc.balanceOf(address(escrow)), donation);
    }
}
