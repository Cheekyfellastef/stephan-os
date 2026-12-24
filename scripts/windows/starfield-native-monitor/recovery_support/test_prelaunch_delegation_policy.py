"""Pure hostile-record tests. No GitHub/native effects or approval issuance."""
from pathlib import Path
import copy
from dataclasses import replace
import importlib.util
import json
import sys
import unittest

SPEC = importlib.util.spec_from_file_location("delegation_policy_under_test", Path(__file__).with_name("prelaunch_delegation_policy.py"))
P = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = P
SPEC.loader.exec_module(P)
DIGEST = "a" * 64
RECORD = "b" * 32
NOW = "2026-12-04T00:00:01Z"


def comment(number=1, *, body=None):
    return {"id": number, "user": {"login": P.OWNER, "id": P.ACCOUNT_ID},
        "body": P.format_record(RECORD, DIGEST) if body is None else body,
        "issue_url": "https://api.github.com/repos/" + P.REPOSITORY + "/issues/1769",
        "url": "https://api.github.com/repos/" + P.REPOSITORY + "/issues/comments/" + str(number),
        "html_url": "https://github.com/" + P.REPOSITORY + "/issues/1769#issuecomment-" + str(number),
        "created_at": "2026-12-04T00:00:00Z", "updated_at": "2026-12-04T00:00:00Z"}


def checkpoint(row=None, **changes):
    # Synthetic already-issued state, not a reconstruction algorithm for a host.
    row = comment() if row is None else row
    value = P.IssuerState(status="COMMITTED_ADOPT", sequence=1,
        current_head_sha256="c" * 64, predecessor_head_sha256="0" * 64,
        record_id=RECORD, envelope_sha256=DIGEST, intended_state="ADOPT_BASELINE",
        body_sha256=P.sha(row["body"].encode("utf8")), comment_id=row["id"], created_utc=row["created_at"])
    return replace(value, **changes)


def evaluate(*rows, digest=DIGEST, now=NOW, issuer=None):
    # Tests bind the first supplied row unless they explicitly choose the issuer
    # state. Real code never derives its authenticated state from list contents.
    issued = checkpoint(rows[0]) if issuer is None and rows else checkpoint() if issuer is None else issuer
    return P.select_latest(tuple(rows), expected_envelope_sha256=digest, observed_utc=now, issuer_state=issued)


def changed_payload(**changes):
    value = P.record(RECORD, DIGEST)
    value.update(changes)
    return "```" + P.MARKER + "\n" + json.dumps(value) + "\n```"


class DelegationTests(unittest.TestCase):
    def refuses(self, rows, reason=None, **kwargs):
        with self.assertRaises(P.DelegationRefused) as failure: evaluate(*rows, **kwargs)
        if reason is not None: self.assertEqual(str(failure.exception), reason)

    def test_valid_evidence_is_not_transport_or_runtime_authority(self):
        result = evaluate(comment()).report()
        self.assertTrue(result["ownerAccountPolicyMatched"])
        for field in ("transportAuthenticatedByThisParser", "issuerHistoryAuthenticatedByThisParser", "newHumanApprovalObserved",
                      "historicalProducerSignatureClaimed", "runtimeAdmission", "opaqueCapabilityIssued"):
            self.assertIs(result[field], False)
        self.assertEqual(result["bodySha256"], P.sha(comment()["body"].encode()))

    def test_latest_is_server_id_order_not_input_order(self):
        self.assertEqual(evaluate(comment(3), comment(1), comment(2)).comment_id, 3)

    def test_newest_revocation_never_falls_back(self):
        revoked = comment(2, body=P.format_record(RECORD, DIGEST, state="REVOKED"))
        self.refuses([comment(), revoked], "RECOVERY_DELEGATION_REVOKED",
            issuer=checkpoint(revoked, status="COMMITTED_REVOKED", intended_state="REVOKED"))

    def test_newest_other_envelope_supersedes_prior_match(self):
        newer = comment(2, body=P.format_record(RECORD, "c" * 64))
        self.refuses([comment(), newer], "RECOVERY_DELEGATION_SUPERSEDED_OR_ENVELOPE_DIFFERS", issuer=checkpoint(newer, envelope_sha256="c" * 64))

    def test_newest_malformed_marker_never_falls_back(self):
        self.refuses([comment(), comment(2, body=P.MARKER + " invalid")])

    def test_newest_case_variant_marker_never_falls_back(self):
        self.refuses([comment(), comment(2, body=P.MARKER.upper())])

    def test_newest_edited_record_holds(self):
        row = comment(2); row["updated_at"] = NOW
        self.refuses([comment(), row], "RECOVERY_RECORD_EDITED", issuer=checkpoint(row))

    def test_append_only_replacement_supersedes_older_invalid_record(self):
        old = comment(); old["updated_at"] = NOW; old["body"] = P.MARKER
        self.assertEqual(evaluate(old, comment(2), issuer=checkpoint(comment(2))).comment_id, 2)

    def test_body_cannot_claim_an_author(self):
        row = comment(); row["user"] = {"login": "outsider", "id": 9}
        row["body"] = changed_payload(author=P.OWNER)
        self.refuses([row], "OWNER_RECOVERY_RECORD_NOT_FOUND")

    def test_server_login_and_numeric_account_both_required(self):
        for login, account in (("outsider", P.ACCOUNT_ID), (P.OWNER, 9), (P.OWNER, str(P.ACCOUNT_ID)), (P.OWNER, True)):
            with self.subTest(login=login, account=account):
                row = comment(); row["user"] = {"login": login, "id": account}
                self.refuses([row], "OWNER_RECOVERY_RECORD_NOT_FOUND")

    def test_unrelated_comments_do_not_supersede(self):
        outsider = comment(3); outsider["user"]["id"] = 9
        self.assertEqual(evaluate(comment(), comment(2, body="ordinary progress"), outsider).comment_id, 1)

    def test_each_server_url_binding_is_required(self):
        for key in ("issue_url", "url", "html_url"):
            with self.subTest(key=key):
                row = comment(); row[key] += "?wrong=1"
                self.refuses([row], "FIXED_REPOSITORY_GOAL_OR_COMMENT_URL_DIFFERS")

    def test_duplicate_or_invalid_comment_ids_refuse(self):
        self.refuses([comment(), comment()], "DUPLICATE_SERVER_COMMENT")
        for value in (None, True, 0, -1, "1", P.MAX_COMMENT_ID + 1):
            with self.subTest(value=value):
                row = comment(); row["id"] = value
                self.refuses([row], "SERVER_COMMENT_ID_INVALID", issuer=checkpoint())

    def test_scope_provenance_and_claims_cannot_change(self):
        changes = ({"operation": "KILL_PROCESS"}, {"goalId": "goal-1"}, {"scope": "launch"},
            {"policyRevision": "generic-intent"}, {"repository": "elsewhere/repo"},
            {"newHumanApprovalObserved": True}, {"newHumanApprovalObserved": 0},
            {"historicalProducerSignatureClaimed": True}, {"loadedMemoryAttestationClaimed": True},
            {"baselineAcceptance": "signed-historical-proof"}, {"extra": False})
        for change in changes:
            with self.subTest(change=change): self.refuses([comment(body=changed_payload(**change))])

    def test_missing_keys_refuse(self):
        value = P.record(RECORD, DIGEST)
        for key in value:
            changed = copy.deepcopy(value); del changed[key]
            with self.subTest(key=key):
                self.refuses([comment(body="```" + P.MARKER + "\n" + json.dumps(changed) + "\n```")])

    def test_unhashable_or_wrong_state_is_typed_refusal(self):
        for state in (None, [], {}, 1, True, "OTHER"):
            with self.subTest(state=state): self.refuses([comment(body=changed_payload(state=state))])

    def test_json_duplicate_keys_and_nonfinite_values_refuse(self):
        body = comment()["body"]
        self.refuses([comment(body=body.replace('"state": "ADOPT_BASELINE"', '"state": "REVOKED", "state": "ADOPT_BASELINE"'))])
        self.refuses([comment(body=body.replace('"newHumanApprovalObserved": false', '"newHumanApprovalObserved": NaN'))])

    def test_top_level_nonobjects_are_refused(self):
        for value in (None, [], True, 1, "hello"):
            with self.subTest(value=value): self.refuses([comment(body="```" + P.MARKER + "\n" + json.dumps(value) + "\n```")])

    def test_fence_ambiguity_and_excess_output_refuse(self):
        body = comment()["body"]
        for changed in ("prefix" + body, body + "suffix", body + body, body.replace("\n", "\r\n"), P.MARKER + "x" * P.MAX_BODY):
            with self.subTest(size=len(changed)): self.refuses([comment(body=changed)])

    def test_unpaired_unicode_is_typed_refusal(self):
        self.refuses([comment(body=P.MARKER + "\ud800")], "RECORD_BODY_ENCODING", issuer=checkpoint())

    def test_future_or_invalid_server_time_refuses(self):
        row = comment(); row["created_at"] = row["updated_at"] = "2026-12-04T00:00:02Z"
        self.refuses([row], "RECOVERY_RECORD_FROM_FUTURE")
        for stamp in (None, "2026-02-30T00:00:00Z", "2026-12-04T00:00:00+00:00", "not-time"):
            with self.subTest(stamp=stamp):
                row = comment(); row["created_at"] = row["updated_at"] = stamp
                self.refuses([row])

    def test_digest_and_record_id_shape_refuse(self):
        for value in (None, True, [], "A" * 64, "a" * 63):
            with self.subTest(value=value): self.refuses([comment()], digest=value)
        for value in (None, True, [], "B" * 32, "b" * 31):
            with self.subTest(value=value): self.refuses([comment(body=changed_payload(recordId=value))])

    def test_complete_bounded_tuple_required(self):
        for value in (None, [], (), (comment(),) * (P.MAX_COMMENTS + 1)):
            with self.subTest(kind=type(value).__name__):
                with self.assertRaises(P.DelegationRefused):
                    P.select_latest(value, expected_envelope_sha256=DIGEST, observed_utc=NOW)

    def test_latest_issued_marker_removal_does_not_revive_older_adopt(self):
        issued = comment(2)
        changed = copy.deepcopy(issued); changed["body"] = "edited to ordinary progress"
        self.refuses([comment(), changed], "EXACT_ISSUED_COMMENT_VERSION_DIFFERS", issuer=checkpoint(issued))

    def test_latest_issued_deletion_does_not_revive_older_adopt(self):
        self.refuses([comment()], "EXACT_ISSUED_COMMENT_MISSING", issuer=checkpoint(comment(2)))

    def test_revocation_survives_disappearance_or_reclassification(self):
        revoked = comment(2, body=P.format_record(RECORD, DIGEST, state="REVOKED"))
        issued = checkpoint(revoked, status="COMMITTED_REVOKED", intended_state="REVOKED")
        for rows in ([comment()], [comment(), comment(2, body="marker removed")]):
            self.refuses(rows, "RECOVERY_DELEGATION_REVOKED", issuer=issued)

    def test_other_envelope_disappearance_preserves_supersession(self):
        newer = comment(2, body=P.format_record(RECORD, "d" * 64))
        self.refuses([comment()], "RECOVERY_DELEGATION_SUPERSEDED_OR_ENVELOPE_DIFFERS",
            issuer=checkpoint(newer, envelope_sha256="d" * 64))

    def test_pending_issuance_including_revocation_holds_before_old_adopt(self):
        for status in ("RESERVED", "PUBLICATION_UNKNOWN", "CHECKPOINT_INCOMPLETE"):
            for intended in ("ADOPT_BASELINE", "REVOKED"):
                with self.subTest(status=status, intended=intended):
                    self.refuses([comment()], "ISSUER_TRANSACTION_PENDING", issuer=checkpoint(status=status, intended_state=intended))

    def test_same_second_edit_is_detected_by_raw_body_digest(self):
        changed = comment(); changed["body"] = changed["body"].replace("  ", " ")
        self.refuses([changed], "EXACT_ISSUED_COMMENT_VERSION_DIFFERS", issuer=checkpoint())

    def test_visible_uncheckpointed_owner_publication_is_a_barrier(self):
        self.refuses([comment(), comment(2)], "UNCHECKPOINTED_RECOVERY_PUBLICATION", issuer=checkpoint())

    def test_missing_or_malformed_issuer_state_is_never_authority(self):
        for issued in (None, {}, True, replace(checkpoint(), sequence=True),
                       replace(checkpoint(), sequence=2), replace(checkpoint(), status="approved")):
            with self.subTest(issued=issued), self.assertRaises(P.DelegationRefused):
                P.select_latest((comment(),), expected_envelope_sha256=DIGEST, observed_utc=NOW, issuer_state=issued)

    def test_issuer_record_binding_cannot_be_replaced_by_current_body(self):
        changed = checkpoint(record_id="d" * 32)
        self.refuses([comment()], "ISSUED_RECORD_ID_DIFFERS", issuer=changed)


if __name__ == "__main__": unittest.main()
