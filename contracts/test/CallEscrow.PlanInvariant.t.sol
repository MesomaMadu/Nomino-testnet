// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {CallEscrowTestBase} from "./CallEscrow.Base.t.sol";
import {CallEscrow} from "../CallEscrow.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";

/// @dev Like the base handler, but also donates USDC straight to the escrow.
contract CallEscrowDonationHandler is Test {
    CallEscrow public escrow;
    MockERC20 public usdc;
    address public payee;

    address[] internal payers;
    mapping(address => uint256) internal keyOf;
    bytes32[] public ids;
    uint256 internal nonce;
    uint256 public totalDonated;

    constructor(CallEscrow escrow_, MockERC20 usdc_, address payee_, address[] memory payers_, uint256[] memory keys_) {
        escrow = escrow_;
        usdc = usdc_;
        payee = payee_;
        for (uint256 i; i < payers_.length; ++i) {
            payers.push(payers_[i]);
            keyOf[payers_[i]] = keys_[i];
        }
    }

    function idsLength() external view returns (uint256) {
        return ids.length;
    }

    function donate(uint256 amount) external {
        amount = bound(amount, 0, 100_000_000);
        usdc.mint(address(escrow), amount);
        totalDonated += amount;
    }

    function open(uint256 pSeed, uint256 budget, uint256 duration) external {
        address p = payers[pSeed % payers.length];
        budget = bound(budget, escrow.MIN_BUDGET(), escrow.MAX_BUDGET());
        duration = bound(duration, 1, escrow.MAX_DURATION());
        usdc.mint(p, budget);
        vm.startPrank(p);
        usdc.approve(address(escrow), budget);
        bytes32 id = escrow.openSession(bytes32(++nonce), payee, budget, uint64(block.timestamp + duration));
        vm.stopPrank();
        ids.push(id);
    }

    function claim(uint256 idSeed, uint256 cum) external {
        if (ids.length == 0) return;
        bytes32 id = ids[idSeed % ids.length];
        (address p,, uint256 budget,,,) = escrow.sessions(id);
        cum = bound(cum, 0, budget + budget / 8);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(keyOf[p], escrow.voucherDigest(id, cum));
        try escrow.claim(id, cum, abi.encodePacked(r, s, v)) {} catch {}
    }

    function finalize(uint256 idSeed) external {
        if (ids.length == 0) return;
        vm.prank(payee);
        try escrow.finalize(ids[idSeed % ids.length]) {} catch {}
    }

    function reclaim(uint256 idSeed) external {
        if (ids.length == 0) return;
        bytes32 id = ids[idSeed % ids.length];
        (address p,,,,,) = escrow.sessions(id);
        vm.prank(p);
        try escrow.reclaim(id) {} catch {}
    }

    function warp(uint256 secs) external {
        skip(bound(secs, 0, 4000));
    }
}

contract CallEscrowDonationInvariantTest is CallEscrowTestBase {
    CallEscrowDonationHandler internal handler;

    function setUp() public override {
        super.setUp();
        address[] memory ps = new address[](3);
        uint256[] memory ks = new uint256[](3);
        ps[0] = payer;
        ks[0] = payerKey;
        ps[1] = payer2;
        ks[1] = payer2Key;
        (ps[2], ks[2]) = makeAddrAndKey("payer3");

        handler = new CallEscrowDonationHandler(escrow, usdc, payee, ps, ks);
        targetSender(makeAddr("invariantSender"));
        targetContract(address(handler));
    }

    /// Escrow balance covers every open session's remainder (>=, donations are stranded);
    /// claimed <= budget always; payee only ever receives claim payouts (never donations).
    function invariant_BalanceCoversOpenRemaindersDespiteDonations() public view {
        uint256 n = handler.idsLength();
        uint256 owed;
        uint256 totalClaimed;
        for (uint256 i; i < n; ++i) {
            (,, uint256 budget, uint256 claimed,, bool closed) = escrow.sessions(handler.ids(i));
            assertLe(claimed, budget, "claimed > budget");
            totalClaimed += claimed;
            if (!closed) owed += budget - claimed;
        }
        assertGe(usdc.balanceOf(address(escrow)), owed, "escrow underfunded");
        assertEq(usdc.balanceOf(payee), totalClaimed, "payee balance != sum claimed");
    }

    /// Stranded surplus never exceeds donations: balance - owed == donations exactly.
    function invariant_SurplusEqualsDonations() public view {
        uint256 n = handler.idsLength();
        uint256 owed;
        for (uint256 i; i < n; ++i) {
            (,, uint256 budget, uint256 claimed,, bool closed) = escrow.sessions(handler.ids(i));
            if (!closed) owed += budget - claimed;
        }
        assertEq(usdc.balanceOf(address(escrow)), owed + handler.totalDonated(), "surplus != donations");
    }
}
