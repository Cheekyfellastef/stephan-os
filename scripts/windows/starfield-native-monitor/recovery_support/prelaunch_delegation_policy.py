"""Candidate purpose-limited policy for protected same-owner recovery admission.

Pure producer/parser only. Deployment through the protected source route is
required before this NEW owner-account delegation policy can be enrolled.
The canonical host must fetch metadata independently through its authenticated
fixed GitHub transport; passing a server-shaped dictionary is not authentication.
No network, publishing, grant issuance, native operations or generic intent change.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import re

REPOSITORY = "Cheekyfellastef/stephan-os"
OWNER = "Cheekyfellastef"
ACCOUNT_ID = 267490109
GOAL = 1769
ACTION = "RETIRE_EXACT_PRELAUNCH_STARFIELD_CONTROLLERS"
POLICY = "starfield-prelaunch-owner-account-delegation-v1"
SCHEMA = "stephanos.starfield-prelaunch-recovery-delegation.v1"
MARKER = "stephanos-starfield-prelaunch-recovery-delegation-v1"
HEX32 = re.compile(r"[0-9a-f]{32}\Z")
HEX64 = re.compile(r"[0-9a-f]{64}\Z")
MAX_BODY = 8192
MAX_COMMENTS = 4096
MAX_COMMENT_ID = (1 << 63) - 1


class DelegationRefused(RuntimeError):
    pass


def require(value, reason):
    if value is not True: raise DelegationRefused(reason)


def sha(raw): return hashlib.sha256(raw).hexdigest()


def body_bytes(body):
    require(type(body) is str, "RECORD_BODY_TYPE")
    try: raw = body.encode("utf8")
    except UnicodeError as error: raise DelegationRefused("RECORD_BODY_ENCODING") from error
    require(0 < len(raw) <= MAX_BODY, "RECORD_BODY_BOUND")
    return raw


def utc(value):
    require(type(value) is str and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", value) is not None,
            "GITHUB_TIMESTAMP_SHAPE")
    try: return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError as error: raise DelegationRefused("GITHUB_TIMESTAMP_INVALID") from error


def record(record_id, envelope_sha256, *, state="ADOPT_BASELINE"):
    require(type(record_id) is str and HEX32.fullmatch(record_id) is not None, "RECORD_ID_INVALID")
    require(type(envelope_sha256) is str and HEX64.fullmatch(envelope_sha256) is not None, "PRIVATE_ENVELOPE_DIGEST_INVALID")
    require(type(state) is str and state in {"ADOPT_BASELINE", "REVOKED"}, "FIXED_RECORD_STATE_REQUIRED")
    return {"schema": SCHEMA, "policyRevision": POLICY, "repository": REPOSITORY,
        "goalId": "goal-1769", "operation": ACTION, "recordId": record_id,
        "privateEnvelopeSha256": envelope_sha256, "state": state,
        "provenance": "automation-authored-standing-request-continuation",
        "baselineAcceptance": "present-time-adoption-of-observations",
        "newHumanApprovalObserved": False, "historicalProducerSignatureClaimed": False,
        "loadedMemoryAttestationClaimed": False, "scope": "cleanup-only"}


def format_record(record_id, envelope_sha256, *, state="ADOPT_BASELINE"):
    payload = record(record_id, envelope_sha256, state=state)
    return "```" + MARKER + "\n" + json.dumps(payload, sort_keys=True, indent=2) + "\n```"


def _parse(body):
    body_bytes(body)
    start, end = "```" + MARKER + "\n", "\n```"
    require(body.startswith(start) and body.endswith(end) and body.lower().count(MARKER) == 1,
            "EXACT_RECOVERY_RECORD_FENCE_REQUIRED")
    def unique(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, "DUPLICATE_RECORD_KEY")
            result[key] = value
        return result
    def constant(value): raise DelegationRefused("NONFINITE_RECORD_VALUE")
    try:
        value = json.loads(body[len(start):-len(end)], object_pairs_hook=unique, parse_constant=constant)
    except (ValueError, TypeError, RecursionError) as error:
        raise DelegationRefused("RECOVERY_RECORD_JSON_INVALID") from error
    require(type(value) is dict, "RECORD_OBJECT_REQUIRED")
    expected = record(value.get("recordId"), value.get("privateEnvelopeSha256"), state=value.get("state"))
    require(set(value) == set(expected) and all(type(value[k]) is type(v) and value[k] == v for k,v in expected.items()),
            "RECOVERY_RECORD_SCOPE_OR_PROVENANCE_CHANGED")
    return value


@dataclass(frozen=True)
class IssuerState:
    """Current state supplied by the qualified issuer storage/host port.

    Constructing this value is NOT authentication. The host must authenticate
    the current rollback-protected head, including pending issuance, under the
    same serialization as grant consumption. A saved hash-chain prefix is not
    sufficient. This pure module has no storage or publication implementation.
    """
    status: str
    sequence: int
    current_head_sha256: str
    predecessor_head_sha256: str
    record_id: str
    envelope_sha256: str
    intended_state: str
    body_sha256: str
    comment_id: int | None = None
    created_utc: str | None = None


def validate_issuer_state(value):
    require(type(value) is IssuerState, "CURRENT_AUTHENTICATED_ISSUER_STATE_REQUIRED")
    require(type(value.status) is str and value.status in {"RESERVED", "PUBLICATION_UNKNOWN",
            "CHECKPOINT_INCOMPLETE", "COMMITTED_ADOPT", "COMMITTED_REVOKED"}, "ISSUER_STATE_INVALID")
    require(type(value.sequence) is int and 0 < value.sequence <= MAX_COMMENT_ID, "ISSUER_SEQUENCE_INVALID")
    for digest in (value.current_head_sha256, value.predecessor_head_sha256, value.body_sha256):
        require(type(digest) is str and HEX64.fullmatch(digest) is not None, "ISSUER_HEAD_OR_BODY_DIGEST_INVALID")
    require((value.sequence == 1) == (value.predecessor_head_sha256 == "0" * 64), "ISSUER_PREDECESSOR_INVALID")
    record(value.record_id, value.envelope_sha256, state=value.intended_state)
    if value.status in {"RESERVED", "PUBLICATION_UNKNOWN", "CHECKPOINT_INCOMPLETE"}:
        raise DelegationRefused("ISSUER_TRANSACTION_PENDING")
    require(value.intended_state == ("REVOKED" if value.status == "COMMITTED_REVOKED" else "ADOPT_BASELINE"),
            "ISSUER_COMMIT_STATE_DIFFERS")
    if value.status == "COMMITTED_REVOKED": raise DelegationRefused("RECOVERY_DELEGATION_REVOKED")
    require(type(value.comment_id) is int and 0 < value.comment_id <= MAX_COMMENT_ID, "ISSUED_COMMENT_ID_INVALID")
    utc(value.created_utc)


@dataclass(frozen=True)
class DelegationEvidence:
    comment_id: int
    created_utc: str
    body_sha256: str
    record_id: str
    private_envelope_sha256: str
    issuer_sequence: int
    issuer_head_sha256: str

    def report(self):
        return {"policyRevision": POLICY, "operation": ACTION, "commentId": self.comment_id,
            "createdUtc": self.created_utc, "bodySha256": self.body_sha256,
            "recordId": self.record_id, "privateEnvelopeSha256": self.private_envelope_sha256,
            "issuerSequence": self.issuer_sequence, "issuerHeadSha256": self.issuer_head_sha256,
            "ownerAccountPolicyMatched": True, "transportAuthenticatedByThisParser": False,
            "issuerHistoryAuthenticatedByThisParser": False,
            "newHumanApprovalObserved": False, "historicalProducerSignatureClaimed": False,
            "runtimeAdmission": False, "opaqueCapabilityIssued": False}


def select_latest(comments, *, expected_envelope_sha256, observed_utc, issuer_state=None):
    """Evaluate only the exact latest-issued record, never scan backward.

    The caller must qualify the fetch/complete pagination and require the same
    latest issuer state AND immutable comment version again at admission. Current
    issuer state must include pending issuance/revocation and resist rollback;
    GitHub list snapshots cannot prove deleted history. This parser authenticates
    neither storage nor transport and cannot consume a grant. Reservations key to
    the original
    attempt+lock, so posting a new record cannot permit repeated retirement.
    """
    validate_issuer_state(issuer_state)
    require(type(comments) is tuple and 0 < len(comments) <= MAX_COMMENTS, "COMPLETE_BOUNDED_COMMENT_OBSERVATION_REQUIRED")
    require(type(expected_envelope_sha256) is str and HEX64.fullmatch(expected_envelope_sha256) is not None,
            "EXPECTED_PRIVATE_ENVELOPE_REQUIRED")
    observed = utc(observed_utc)
    require(issuer_state.envelope_sha256 == expected_envelope_sha256, "RECOVERY_DELEGATION_SUPERSEDED_OR_ENVELOPE_DIFFERS")
    issued, seen = None, set()
    for comment in comments:
        require(type(comment) is dict and type(comment.get("id")) is int and 0 < comment["id"] <= MAX_COMMENT_ID,
                "SERVER_COMMENT_ID_INVALID")
        require(comment["id"] not in seen, "DUPLICATE_SERVER_COMMENT")
        seen.add(comment["id"])
        if comment["id"] == issuer_state.comment_id: issued = comment
        author = comment.get("user")
        if (type(author) is not dict or author.get("login") != OWNER
                or type(author.get("id")) is not int or author["id"] != ACCOUNT_ID):
            continue
        body = comment.get("body")
        if type(body) is not str or MARKER not in body.lower(): continue
        require(comment["id"] <= issuer_state.comment_id, "UNCHECKPOINTED_RECOVERY_PUBLICATION")
    require(issued is not None, "EXACT_ISSUED_COMMENT_MISSING")
    latest = issued
    author = latest.get("user")
    require(type(author) is dict and author.get("login") == OWNER
            and type(author.get("id")) is int and author["id"] == ACCOUNT_ID,
            "OWNER_RECOVERY_RECORD_NOT_FOUND")
    require(latest.get("issue_url") == "https://api.github.com/repos/" + REPOSITORY + "/issues/1769"
                and latest.get("url") == "https://api.github.com/repos/" + REPOSITORY + "/issues/comments/" + str(latest["id"])
                and latest.get("html_url") == "https://github.com/" + REPOSITORY + "/issues/1769#issuecomment-" + str(latest["id"]),
                "FIXED_REPOSITORY_GOAL_OR_COMMENT_URL_DIFFERS")
    require(latest.get("updated_at") == latest.get("created_at"), "RECOVERY_RECORD_EDITED")
    require(latest.get("created_at") == issuer_state.created_utc
            and sha(body_bytes(latest.get("body"))) == issuer_state.body_sha256,
            "EXACT_ISSUED_COMMENT_VERSION_DIFFERS")
    created = utc(latest.get("created_at"))
    require(created <= observed, "RECOVERY_RECORD_FROM_FUTURE")
    payload = _parse(latest["body"])
    require(payload["state"] == "ADOPT_BASELINE", "RECOVERY_DELEGATION_REVOKED")
    require(payload["privateEnvelopeSha256"] == expected_envelope_sha256, "RECOVERY_DELEGATION_SUPERSEDED_OR_ENVELOPE_DIFFERS")
    require(payload["recordId"] == issuer_state.record_id, "ISSUED_RECORD_ID_DIFFERS")
    return DelegationEvidence(latest["id"], latest["created_at"], sha(body_bytes(latest["body"])),
                              payload["recordId"], expected_envelope_sha256,
                              issuer_state.sequence, issuer_state.current_head_sha256)


if __name__ == "__main__":
    raise SystemExit("PROTECTED_POLICY_ENROLLMENT_AND_AUTHENTICATED_HOST_REQUIRED")
