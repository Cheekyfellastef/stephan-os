"""Internal effect-handle ownership for the source-qualified recovery host.

No standalone admission, PID/path selector, terminate call or debugger operation.
The host derives exactly two identities from its authenticated recovery grant.
Read-only WindowsProcessPins remains unchanged and grants no effect rights.
"""
from dataclasses import dataclass
import threading

_HELD = []


class ControllerHandleError(RuntimeError):
    pass


@dataclass
class _Slot:
    role: str
    identity: object
    state: str = "OPEN_UNACKNOWLEDGED"
    handle: object = None
    borrowed: object = None


class _NativeHandles:
    def __init__(self, query_pins):
        # The canonical host supplies its already source-qualified query port.
        # That port declares the exact native ABI; its read-only handles remain
        # separate from the handles owned by this component.
        self.query = query_pins

    def open(self, identity):
        # PROCESS_TERMINATE | QUERY_LIMITED_INFORMATION | SYNCHRONIZE only.
        # No VM access, thread context, inheritance or privilege adjustment.
        return self.query.kernel.OpenProcess(0x101001, False, identity.pid)

    def identity(self, handle): return self.query._identity(handle)

    def alive(self, handle):
        state = self.query.kernel.WaitForSingleObject(handle, 0)
        if state not in (0, 258):
            raise ControllerHandleError("CONTROLLER_HANDLE_WAIT_UNPROVEN")
        return state == 258

    def close(self, handle):
        if not self.query.kernel.CloseHandle(handle):
            raise ControllerHandleError("CONTROLLER_HANDLE_CLOSE_UNPROVEN")


class WindowsControllerHandles:
    """One host, grant and thread; only host-derived python/splash instances.

    host.require_controller_handle(...) must check authentic source qualification,
    one-use admission, existing transaction, exact expected ProcessIdentity and
    continuously retained query handle. Host-shaped input is not admission.
    The host must retain this object BEFORE calling retain(). Unknown open/close
    outcomes retain the same graph; no automatic retry or alternate PID exists.
    """
    def __init__(self, host, grant, query_pins, backend_module, *, api=None):
        if grant is None or _HELD:
            raise ControllerHandleError("GRANT_REQUIRED_OR_HANDLE_CUSTODY_HELD")
        self.host, self.grant, self.query, self.backend = host, grant, query_pins, backend_module
        self.thread = threading.get_ident()
        self.slots, self.failed, self.closed = {}, False, False
        host.require_controller_handle(self, "construct", None, grant)
        self.api = _NativeHandles(query_pins) if api is None else api

    def _check(self):
        if self.closed or threading.get_ident() != self.thread:
            raise ControllerHandleError("CONTROLLER_HANDLE_OWNER_OR_LIFETIME_DIFFERS")

    def _hold(self):
        self.failed = True
        if not any(item is self for item in _HELD): _HELD.append(self)

    def retain(self, role):
        self._check()
        if self.failed or role not in ("python", "splash") or role in self.slots:
            raise ControllerHandleError("FIXED_CONTROLLER_ROLE_ONE_SHOT_REQUIRED")
        identity = self.host.require_controller_handle(self, "retain", role, self.grant)
        # Query-port validation is independently required before opening effect
        # rights, including the expected identity's exact native type and birth.
        if self.query.retain(identity.pid, identity) != identity or not self.query.alive(identity):
            raise ControllerHandleError("ORIGINAL_QUERY_HANDLE_UNPROVEN")
        if any(item.identity.pid == identity.pid for item in self.slots.values()):
            raise ControllerHandleError("TWO_DISTINCT_CONTROLLER_INSTANCES_REQUIRED")
        slot = _Slot(role, identity)
        self.slots[role] = slot  # Own the unknown result before the native call.
        try:
            slot.handle = self.api.open(identity)
            if not slot.handle:
                slot.state = "OPEN_REFUSED_NO_HANDLE"
                raise ControllerHandleError("CONTROLLER_EFFECT_HANDLE_UNAVAILABLE")
            slot.state = "HANDLE_RETAINED"
            if (self.api.identity(slot.handle) != identity or not self.api.alive(slot.handle)
                    or not self.query.alive(identity)):
                raise ControllerHandleError("CONTROLLER_EFFECT_IDENTITY_CHANGED")
            slot.borrowed = self.backend.BorrowedTarget(role, int(slot.handle), identity.pid,
                                                       identity.created_filetime, identity.image)
            slot.state = "EXACT_LIVE_HANDLE"
            return slot.borrowed
        except BaseException:
            self._hold()
            raise

    def revalidate(self, target):
        self._check()
        if self.failed:
            raise ControllerHandleError("CONTROLLER_HANDLE_CUSTODY_HELD")
        slot = self.slots.get(target.role)
        if slot is None or slot.borrowed is not target or slot.state != "EXACT_LIVE_HANDLE":
            raise ControllerHandleError("BORROWED_TARGET_NOT_OWNED")
        expected = self.host.require_controller_handle(self, "revalidate", slot.role, self.grant)
        if (expected != slot.identity or self.api.identity(slot.handle) != expected
                or not self.api.alive(slot.handle) or not self.query.alive(expected)):
            raise ControllerHandleError("RETAINED_CONTROLLER_DRIFT")

    def close(self):
        self._check()
        # The host must prove attachment/event custody safely ended. Merely
        # keeping a Python Thread object is not sufficient for this callback.
        self.host.require_controller_handle(self, "close-after-backend-terminal", None, self.grant)
        errors = []
        for slot in self.slots.values():
            if slot.state in ("CLOSED", "OPEN_REFUSED_NO_HANDLE"): continue
            if slot.state in ("OPEN_UNACKNOWLEDGED", "CLOSE_UNACKNOWLEDGED"):
                errors.append(ControllerHandleError("CONTROLLER_HANDLE_OUTCOME_UNCERTAIN"))
                continue
            slot.state = "CLOSE_UNACKNOWLEDGED"
            try:
                self.api.close(slot.handle)
                slot.state = "CLOSED"
            except BaseException as error:
                errors.append(error)
        if errors:
            self._hold()
            raise BaseExceptionGroup("Controller handle custody retained", errors)
        self.closed = True
        if any(item is self for item in _HELD): _HELD.remove(self)
        # Failure history remains failed; close success never grants retry or
        # promotes an unsuccessful operation into a retirement result.


if __name__ == "__main__":
    raise SystemExit("QUALIFIED_CANONICAL_HOST_REQUIRED")
