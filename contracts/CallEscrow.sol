// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title CallEscrow
/// @notice Arc Testnet only. NOT audited. Do not hold real funds.
/// @dev Holds a payer's USDC budget for one call and settles cumulative signed vouchers.
/// Expiry belongs to the session, not to each voucher. Amounts use six-decimal USDC units.
/// Claims pay only the payee; finalization and reclamation pay only the payer, so a
/// blocklisted party can block only their own payout. Accounting uses stored amounts,
/// never the contract's token balance.
contract CallEscrow is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public constant USDC = IERC20(0x3600000000000000000000000000000000000000);
    uint256 public constant GRACE = 3600;
    uint256 public constant MAX_DURATION = 7200;
    uint256 public constant MAX_BUDGET = 50_000_000;
    uint256 public constant MIN_BUDGET = 1_000_000;
    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256("Voucher(bytes32 sessionId,uint256 cumulativeAmount)");

    struct Session {
        address payer;
        address payee;
        uint256 budget;
        uint256 claimed;
        uint64 expiry;
        bool closed;
    }

    mapping(bytes32 => Session) public sessions;
    mapping(address => address) public settlerOf;

    error InvalidTokenDecimals();
    error SessionAlreadyExists();
    error SessionNotFound();
    error SessionAlreadyClosed();
    error InvalidPayee();
    error InvalidBudget();
    error InvalidExpiry();
    error ClaimWindowExpired();
    error InvalidCumulativeAmount();
    error InvalidSignature();
    error NotPayeeOrSettler();
    error NotPayer();
    error GraceNotElapsed();

    event SessionOpened(
        bytes32 indexed id,
        address indexed payer,
        address indexed payee,
        uint256 budget,
        uint64 expiry
    );
    event Claimed(bytes32 indexed id, uint256 delta, uint256 cumulative);
    event Finalized(bytes32 indexed id, uint256 refund);
    event Reclaimed(bytes32 indexed id, uint256 refund);
    event SettlerSet(address indexed payee, address settler);

    /// @notice Initialize the signing domain and require six-decimal USDC.
    constructor() EIP712("CallEscrow", "1") {
        if (IERC20Metadata(address(USDC)).decimals() != 6) revert InvalidTokenDecimals();
    }

    /// @notice Fund a new session for a distinct, nonzero payee.
    /// @param salt Payer-selected salt; a session identifier cannot be reused.
    /// @param payee Recipient of all voucher payouts.
    /// @param budget Approved USDC amount, between MIN_BUDGET and MAX_BUDGET inclusive.
    /// @param expiry Future session expiry, at most MAX_DURATION seconds from now.
    /// @return id Hash of the payer and salt encoded with abi.encode.
    function openSession(bytes32 salt, address payee, uint256 budget, uint64 expiry)
        external
        nonReentrant
        returns (bytes32 id)
    {
        id = keccak256(abi.encode(msg.sender, salt));
        if (sessions[id].payer != address(0)) revert SessionAlreadyExists();
        if (payee == address(0) || payee == msg.sender) revert InvalidPayee();
        if (budget < MIN_BUDGET || budget > MAX_BUDGET) revert InvalidBudget();
        if (block.timestamp >= expiry || expiry > block.timestamp + MAX_DURATION) {
            revert InvalidExpiry();
        }

        sessions[id] = Session({
            payer: msg.sender,
            payee: payee,
            budget: budget,
            claimed: 0,
            expiry: expiry,
            closed: false
        });
        USDC.safeTransferFrom(msg.sender, address(this), budget);
        emit SessionOpened(id, msg.sender, payee, budget, expiry);
    }

    /// @notice Redeem a payer-signed cumulative voucher; anyone may submit it.
    /// @dev Pays only the stored payee and never closes the session. Replayed or lower
    /// vouchers revert without payment. Claims are allowed through expiry + GRACE inclusive.
    /// Signature verification is read-only; accounting is updated before token transfer.
    /// @param id Existing open session identifier.
    /// @param cumulative Total authorized payout, strictly above claimed and at most budget.
    /// @param signature Payer's EOA ECDSA or ERC-1271 signature over voucherDigest.
    function claim(bytes32 id, uint256 cumulative, bytes calldata signature) external nonReentrant {
        Session storage session = sessions[id];
        if (session.payer == address(0)) revert SessionNotFound();
        if (session.closed) revert SessionAlreadyClosed();
        if (block.timestamp > uint256(session.expiry) + GRACE) revert ClaimWindowExpired();
        if (cumulative > session.budget || cumulative <= session.claimed) {
            revert InvalidCumulativeAmount();
        }
        if (!SignatureChecker.isValidSignatureNow(session.payer, voucherDigest(id, cumulative), signature)) {
            revert InvalidSignature();
        }

        uint256 delta = cumulative - session.claimed;
        session.claimed = cumulative;
        USDC.safeTransfer(session.payee, delta);
        emit Claimed(id, delta, cumulative);
    }

    /// @notice Close a session and refund its unclaimed budget; payee or registered settler only.
    /// @dev Restricted so a third party cannot close immediately after an old voucher is
    /// claimed and cut the payee off from the final amount. No expiry restriction applies.
    /// If nothing was claimed, the payer receives the entire budget.
    /// @param id Existing open session identifier.
    function finalize(bytes32 id) external nonReentrant {
        Session storage session = sessions[id];
        if (session.payer == address(0)) revert SessionNotFound();
        if (session.closed) revert SessionAlreadyClosed();
        if (msg.sender != session.payee && msg.sender != settlerOf[session.payee]) {
            revert NotPayeeOrSettler();
        }

        session.closed = true;
        uint256 refund = session.budget - session.claimed;
        if (refund > 0) USDC.safeTransfer(session.payer, refund);
        emit Finalized(id, refund);
    }

    /// @notice Close a session and refund its unclaimed budget after the grace period; payer only.
    /// @dev Requires strictly later than expiry + GRACE. Refunds only the stored payer.
    /// @param id Existing open session identifier.
    function reclaim(bytes32 id) external nonReentrant {
        Session storage session = sessions[id];
        if (session.payer == address(0)) revert SessionNotFound();
        if (session.closed) revert SessionAlreadyClosed();
        if (msg.sender != session.payer) revert NotPayer();
        if (block.timestamp <= uint256(session.expiry) + GRACE) revert GraceNotElapsed();

        session.closed = true;
        uint256 refund = session.budget - session.claimed;
        if (refund > 0) USDC.safeTransfer(session.payer, refund);
        emit Reclaimed(id, refund);
    }

    /// @notice Register or clear the caller's settler for session finalization.
    /// @param settler Authorized settler address; zero clears the registration.
    function setSettler(address settler) external {
        settlerOf[msg.sender] = settler;
        emit SettlerSet(msg.sender, settler);
    }

    /// @notice Compute the EIP-712 digest of a cumulative voucher for clients.
    /// @param sessionId Session covered by the voucher; expiry is stored in the session.
    /// @param cumulativeAmount Authorized total payout in raw USDC units.
    /// @return digest Digest bound to this chain and contract instance.
    function voucherDigest(bytes32 sessionId, uint256 cumulativeAmount) public view returns (bytes32 digest) {
        return _hashTypedDataV4(keccak256(abi.encode(VOUCHER_TYPEHASH, sessionId, cumulativeAmount)));
    }
}
