// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {CallEscrow} from "../CallEscrow.sol";
import {CallEscrowTestBase} from "./CallEscrow.Base.t.sol";
import {MaliciousERC20} from "../test-helpers/MaliciousERC20.sol";

/// @notice Test plan 13.1 (1): EIP-712 domain separation, digests built by hand.
contract CallEscrowPlanSignatureTest is CallEscrowTestBase {
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    bytes32 internal id;

    function setUp() public override {
        super.setUp();
        id = _openDefault();
    }

    function _handDigest(string memory name, string memory version, uint256 chainId_, address vc, bytes32 sid, uint256 cum)
        internal
        view
        returns (bytes32)
    {
        bytes32 domainSep =
            keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256(bytes(name)), keccak256(bytes(version)), chainId_, vc));
        bytes32 structHash = keccak256(abi.encode(escrow.VOUCHER_TYPEHASH(), sid, cum));
        return keccak256(abi.encodePacked("\x19\x01", domainSep, structHash));
    }

    function _signDigest(bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(payerKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function _expectRejected(bytes memory sig, uint256 cum) internal {
        vm.prank(stranger);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, cum, sig);
        // nothing was paid, nothing recorded
        assertEq(usdc.balanceOf(payee), 0);
        assertEq(_claimed(id), 0);
    }

    function test_Domain_HandBuiltCorrectDigestMatchesContractAndIsAccepted() public {
        bytes32 d = _handDigest("CallEscrow", "1", block.chainid, address(escrow), id, 4_000_000);
        assertEq(d, escrow.voucherDigest(id, 4_000_000));
        vm.prank(stranger);
        escrow.claim(id, 4_000_000, _signDigest(d));
        assertEq(usdc.balanceOf(payee), 4_000_000);
        assertEq(_claimed(id), 4_000_000);
    }

    function test_Domain_WrongChainIdReverts() public {
        bytes memory sig = _signDigest(_handDigest("CallEscrow", "1", block.chainid + 1, address(escrow), id, 4_000_000));
        _expectRejected(sig, 4_000_000);
    }

    function testFuzz_Domain_AnyOtherChainIdReverts(uint256 otherChain) public {
        vm.assume(otherChain != block.chainid);
        bytes memory sig = _signDigest(_handDigest("CallEscrow", "1", otherChain, address(escrow), id, 3_000_000));
        _expectRejected(sig, 3_000_000);
    }

    function test_Domain_VoucherSignedBeforeChainIdChangeRevertsAfter() public {
        bytes memory sig = _sig(payerKey, id, 4_000_000); // valid on the current chain id
        vm.chainId(block.chainid + 1);
        vm.prank(stranger);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, 4_000_000, sig);
        assertEq(usdc.balanceOf(payee), 0);
    }

    function test_Domain_VoucherForDifferentEscrowInstanceReverts() public {
        CallEscrow other = new CallEscrow();
        assertTrue(address(other) != address(escrow));
        // other's own legitimate digest for the same session id / amount
        bytes32 otherDigest = other.voucherDigest(id, 4_000_000);
        assertEq(otherDigest, _handDigest("CallEscrow", "1", block.chainid, address(other), id, 4_000_000));
        assertTrue(otherDigest != escrow.voucherDigest(id, 4_000_000));
        _expectRejected(_signDigest(otherDigest), 4_000_000);
    }

    function test_Domain_WrongNameReverts() public {
        bytes memory sig = _signDigest(_handDigest("CallEscrow2", "1", block.chainid, address(escrow), id, 4_000_000));
        _expectRejected(sig, 4_000_000);
        sig = _signDigest(_handDigest("callescrow", "1", block.chainid, address(escrow), id, 4_000_000));
        _expectRejected(sig, 4_000_000);
    }

    function test_Domain_WrongVersionReverts() public {
        bytes memory sig = _signDigest(_handDigest("CallEscrow", "2", block.chainid, address(escrow), id, 4_000_000));
        _expectRejected(sig, 4_000_000);
        sig = _signDigest(_handDigest("CallEscrow", "", block.chainid, address(escrow), id, 4_000_000));
        _expectRejected(sig, 4_000_000);
    }

    function test_Domain_RightDomainButSignedAmountDiffersReverts() public {
        bytes memory sig = _signDigest(_handDigest("CallEscrow", "1", block.chainid, address(escrow), id, 4_000_000));
        vm.prank(stranger);
        vm.expectRevert(CallEscrow.InvalidSignature.selector);
        escrow.claim(id, 5_000_000, sig);
    }
}

/// @notice Test plan 13.1 (2): re-entrancy through a malicious USDC at the constant address.
contract CallEscrowPlanReentrancyTest is Test {
    address internal constant USDC_ADDR = 0x3600000000000000000000000000000000000000;
    uint256 internal constant BUDGET = 10_000_000;
    uint256 internal constant FUNDS = 1_000_000_000;
    uint256 internal constant OUTER_CUM = 4_000_000;
    uint256 internal constant BIG_CUM = 8_000_000;

    enum Outer {
        Claim,
        Finalize,
        Reclaim,
        Open
    }

    enum Act {
        Open,
        Claim,
        Finalize,
        Reclaim
    }

    CallEscrow internal escrow;
    MaliciousERC20 internal tok;

    address internal payer;
    uint256 internal payerKey;
    address internal payee = makeAddr("payee");
    address internal stranger = makeAddr("stranger");

    bytes32 internal idA; // outer target for claim / finalize (payer = EOA)
    bytes32 internal idA2; // re-entrant target for claim / finalize (payer = EOA, token is payee's settler)
    bytes32 internal idB; // re-entrant target for reclaim (payer = token, past grace)
    bytes32 internal idB2; // outer target for reclaim (payer = token, past grace)
    bytes32 internal idOuterOpen; // session created by the outer openSession
    bytes32 internal idReentrantOpen; // session a successful re-entrant openSession would create

    function setUp() public {
        vm.warp(1_000_000);
        MaliciousERC20 impl = new MaliciousERC20();
        vm.etch(USDC_ADDR, address(impl).code);
        // On Arc the account at the USDC address may already hold chain state in low storage slots;
        // clear them so the mock's own storage starts empty (Arc Foundry loads that state).
        for (uint256 i; i < 8; ++i) vm.store(USDC_ADDR, bytes32(i), bytes32(0));
        tok = MaliciousERC20(USDC_ADDR);
        escrow = new CallEscrow(); // decimals() == 6 check passes against the etched token

        (payer, payerKey) = makeAddrAndKey("payer");
        tok.mint(payer, FUNDS);
        vm.prank(payer);
        tok.approve(address(escrow), type(uint256).max);
        tok.mint(address(tok), FUNDS);

        // sessions whose payer is the token itself, expiring almost immediately
        idB = tok.openAs(address(escrow), "B", payee, BUDGET, uint64(block.timestamp + 1));
        idB2 = tok.openAs(address(escrow), "B2", payee, BUDGET, uint64(block.timestamp + 1));
        // long-lived sessions with an EOA payer
        idA = _openAsPayer("A");
        idA2 = _openAsPayer("A2");
        vm.warp(block.timestamp + 3602); // B, B2 are now past expiry + GRACE; A, A2 still claimable

        vm.prank(payee);
        escrow.setSettler(address(tok)); // makes a re-entrant finalize authorised but for the guard

        idOuterOpen = keccak256(abi.encode(payer, bytes32("O")));
        idReentrantOpen = keccak256(abi.encode(address(tok), keccak256("re")));
    }

    function _openAsPayer(bytes32 salt) internal returns (bytes32 id) {
        vm.prank(payer);
        id = escrow.openSession(salt, payee, BUDGET, uint64(block.timestamp + 7200));
    }

    function _sign(bytes32 id, uint256 cum) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(payerKey, escrow.voucherDigest(id, cum));
        return abi.encodePacked(r, s, v);
    }

    function _payload(Act a) internal view returns (bytes memory) {
        if (a == Act.Open) {
            return abi.encodeCall(
                escrow.openSession, (keccak256("re"), payee, BUDGET, uint64(block.timestamp + 3600))
            );
        }
        if (a == Act.Claim) return abi.encodeCall(escrow.claim, (idA2, BIG_CUM, _sign(idA2, BIG_CUM)));
        if (a == Act.Finalize) return abi.encodeCall(escrow.finalize, (idA2));
        return abi.encodeCall(escrow.reclaim, (idB));
    }

    function _claimed(bytes32 id) internal view returns (uint256 c) {
        (,,, c,,) = escrow.sessions(id);
    }

    function _closed(bytes32 id) internal view returns (bool c) {
        (,,,,, c) = escrow.sessions(id);
    }

    function _run(Outer o, Act a) internal {
        bytes memory sigA = _sign(idA, OUTER_CUM);
        bytes memory p = _payload(a);
        tok.arm(o == Outer.Open ? MaliciousERC20.Hook.OnTransferFrom : MaliciousERC20.Hook.OnTransfer, p);

        uint256 payerBefore = tok.balanceOf(payer);

        // ---- outer call: must succeed despite the rejected re-entrant call ----
        if (o == Outer.Claim) {
            vm.prank(stranger);
            escrow.claim(idA, OUTER_CUM, sigA);
        } else if (o == Outer.Finalize) {
            vm.prank(payee);
            escrow.finalize(idA);
        } else if (o == Outer.Reclaim) {
            tok.callReclaim(address(escrow), idB2);
        } else {
            vm.prank(payer);
            escrow.openSession("O", payee, BUDGET, uint64(block.timestamp + 3600));
        }

        // ---- the hook fired and every re-entrant attempt was rejected by the guard ----
        assertTrue(tok.fired(), "hook did not fire");
        assertFalse(tok.reentrySucceeded(), "re-entrant call succeeded");
        assertEq(tok.errSelector(), ReentrancyGuard.ReentrancyGuardReentrantCall.selector, "wrong rejection");

        // ---- outer accounting unaffected ----
        uint256 payeeBal = tok.balanceOf(payee);
        if (o == Outer.Claim) {
            assertEq(_claimed(idA), OUTER_CUM);
            assertFalse(_closed(idA));
            assertEq(payeeBal, OUTER_CUM);
        } else if (o == Outer.Finalize) {
            assertTrue(_closed(idA));
            assertEq(tok.balanceOf(payer), payerBefore + BUDGET);
            assertEq(payeeBal, 0);
        } else if (o == Outer.Reclaim) {
            assertTrue(_closed(idB2));
            assertEq(payeeBal, 0);
        } else {
            (address sp,, uint256 sb, uint256 sc,,) = escrow.sessions(idOuterOpen);
            assertEq(sp, payer);
            assertEq(sb, BUDGET);
            assertEq(sc, 0);
            assertEq(tok.balanceOf(payer), payerBefore - BUDGET);
            assertEq(payeeBal, 0);
        }

        // ---- no side effects of the rejected re-entrant call ----
        assertEq(_claimed(idA2), 0, "A2 claimed");
        assertFalse(_closed(idA2), "A2 closed");
        assertFalse(_closed(idB), "B reclaimed");
        (address rp,,,,,) = escrow.sessions(idReentrantOpen);
        assertEq(rp, address(0), "re-entrant session created");

        // ---- no double payment / conservation ----
        assertLe(payeeBal, o == Outer.Claim ? OUTER_CUM : 0, "payee paid more than signed");
        _assertConservation(payeeBal);
    }

    function _assertConservation(uint256 payeeBal) internal view {
        bytes32[6] memory ids = [idA, idA2, idB, idB2, idOuterOpen, idReentrantOpen];
        uint256 owed;
        uint256 totalClaimed;
        for (uint256 i; i < ids.length; ++i) {
            (address sp,, uint256 budget, uint256 claimed,, bool closed) = escrow.sessions(ids[i]);
            if (sp == address(0)) continue;
            assertLe(claimed, budget, "claimed > budget");
            totalClaimed += claimed;
            if (!closed) owed += budget - claimed;
        }
        assertEq(tok.balanceOf(address(escrow)), owed, "escrow balance != open remainders");
        assertEq(payeeBal, totalClaimed, "payee balance != sum claimed");
    }

    // ---- hook inside transfer, outer = claim ----
    function test_Reenter_TransferDuringClaim_Open() public { _run(Outer.Claim, Act.Open); }
    function test_Reenter_TransferDuringClaim_Claim() public { _run(Outer.Claim, Act.Claim); }
    function test_Reenter_TransferDuringClaim_Finalize() public { _run(Outer.Claim, Act.Finalize); }
    function test_Reenter_TransferDuringClaim_Reclaim() public { _run(Outer.Claim, Act.Reclaim); }

    // ---- hook inside transfer, outer = finalize ----
    function test_Reenter_TransferDuringFinalize_Open() public { _run(Outer.Finalize, Act.Open); }
    function test_Reenter_TransferDuringFinalize_Claim() public { _run(Outer.Finalize, Act.Claim); }
    function test_Reenter_TransferDuringFinalize_Finalize() public { _run(Outer.Finalize, Act.Finalize); }
    function test_Reenter_TransferDuringFinalize_Reclaim() public { _run(Outer.Finalize, Act.Reclaim); }

    // ---- hook inside transfer, outer = reclaim ----
    function test_Reenter_TransferDuringReclaim_Open() public { _run(Outer.Reclaim, Act.Open); }
    function test_Reenter_TransferDuringReclaim_Claim() public { _run(Outer.Reclaim, Act.Claim); }
    function test_Reenter_TransferDuringReclaim_Finalize() public { _run(Outer.Reclaim, Act.Finalize); }
    function test_Reenter_TransferDuringReclaim_Reclaim() public { _run(Outer.Reclaim, Act.Reclaim); }

    // ---- hook inside transferFrom, outer = openSession ----
    function test_Reenter_TransferFromDuringOpen_Open() public { _run(Outer.Open, Act.Open); }
    function test_Reenter_TransferFromDuringOpen_Claim() public { _run(Outer.Open, Act.Claim); }
    function test_Reenter_TransferFromDuringOpen_Finalize() public { _run(Outer.Open, Act.Finalize); }
    function test_Reenter_TransferFromDuringOpen_Reclaim() public { _run(Outer.Open, Act.Reclaim); }

    /// Control: the re-entrant payloads really are authorised outside the guard, so the
    /// guard (not an auth/signature failure) is what rejected them above.
    function test_Control_PayloadsSucceedWhenNotReentrant() public {
        vm.prank(stranger);
        (bool ok,) = address(escrow).call(_payload(Act.Claim));
        assertTrue(ok, "claim payload invalid");
        assertEq(_claimed(idA2), BIG_CUM);

        vm.prank(address(tok));
        (ok,) = address(escrow).call(_payload(Act.Finalize));
        assertTrue(ok, "finalize payload unauthorised");

        vm.prank(address(tok));
        (ok,) = address(escrow).call(_payload(Act.Reclaim));
        assertTrue(ok, "reclaim payload unauthorised");

        vm.prank(address(tok));
        (ok,) = address(escrow).call(_payload(Act.Open));
        assertTrue(ok, "open payload invalid");
    }
}
