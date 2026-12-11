import re

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import now_datetime

from rescue_net.access_policy import (
    rn_actor,
    is_system_manager,
)


# Public self-registration. A new account is always created with an
# empty effective `role` (so `_effective_role` resolves to "viewer",
# read-only) and the chosen role parked in `requested_role` /
# `role_request_status = "pending"` for the existing
# verification-approval flow to grant.
PUBLIC_SIGNUP_ROLES = {
    "relawan": "volunteer",
    "donatur": "viewer",
    "organisasi": "viewer",
    "petugas_posko": "viewer",
    # Pelapor Terverifikasi: only reports needs at any posko (services/reporter.py)
    "pelapor": "verified_reporter",
}


ROLE_MATRIX = [
    {
        "role": "viewer",
        "scope": "assigned",
        "can_verify": False,
        "can_view_sensitive": False,
    },
    {
        "role": "volunteer",
        "scope": "assigned",
        "can_verify": False,
        "can_view_sensitive": False,
    },
    {
        "role": "posko_operator",
        "scope": "posko",
        "can_verify": True,
        "can_view_sensitive": True,
    },
    {
        "role": "medical_operator",
        "scope": "posko",
        "can_verify": True,
        "can_view_sensitive": True,
    },
    {
        "role": "shelter_operator",
        "scope": "posko",
        "can_verify": True,
        "can_view_sensitive": True,
    },
    {
        "role": "verified_reporter",
        "scope": "report_need_any_posko",
        "can_verify": False,
        "can_view_sensitive": False,
    },
    {
        "role": "command_center",
        "scope": "global",
        "can_verify": True,
        "can_view_sensitive": True,
    },
]


def _require_login():
    user = frappe.session.user

    if not user or user == "Guest":
        frappe.throw(
            "Login Frappe diperlukan",
            frappe.AuthenticationError,
        )

    return user


def _actor_doc():
    user = _require_login()

    if (
        user == "Administrator"
        or is_system_manager(user)
    ):
        return None

    actor = rn_actor()

    if not actor:
        frappe.throw(
            "RN User Account aktif diperlukan",
            frappe.PermissionError,
        )

    return actor


def _value(doc, fieldname, default=None):
    if doc is None:
        return default

    value = getattr(doc, fieldname, None)

    return default if value is None else value


def _effective_role(actor):
    user = frappe.session.user

    if (
        user == "Administrator"
        or is_system_manager(user)
    ):
        return "system_manager"

    return _value(actor, "role", "viewer") or "viewer"


def _memberships(actor):
    if actor is None:
        return []

    return frappe.get_all(
        "RN Organization Membership",
        filters={
            "user_account": actor.name,
            "status": "approved",
        },
        fields=[
            "name",
            "organization",
            "membership_role",
            "status",
        ],
        limit_page_length=500,
    )


def _assignments(actor):
    if actor is None:
        return []

    return frappe.get_all(
        "RN Posko Assignment",
        filters={
            "user_account": actor.name,
            "status": "approved",
        },
        fields=[
            "name",
            "posko",
            "assignment_role",
            "status",
        ],
        limit_page_length=500,
    )


def _primary_organization(actor, memberships):
    direct = _value(actor, "organization")

    if direct:
        return direct

    for row in memberships:
        if row.get("organization"):
            return row.get("organization")

    return None


def _primary_posko(actor, assignments):
    direct = _value(actor, "posko")

    if direct:
        return direct

    for row in assignments:
        if row.get("posko"):
            return row.get("posko")

    return None


def _capabilities(role):
    if role == "system_manager":
        return {
            "scope": "global",
            "can_verify": True,
            "can_view_sensitive": True,
        }

    row = next(
        (
            item
            for item in ROLE_MATRIX
            if item["role"] == role
        ),
        None,
    )

    if not row:
        return {
            "scope": "assigned",
            "can_verify": False,
            "can_view_sensitive": False,
        }

    return {
        "scope": row["scope"],
        "can_verify": row["can_verify"],
        "can_view_sensitive":
            row["can_view_sensitive"],
    }


@frappe.whitelist()
def roles():
    _require_login()

    return {
        "roles": ROLE_MATRIX,
    }


@frappe.whitelist()
def me():
    user = _require_login()
    actor = _actor_doc()

    if actor is None:
        role = "system_manager"

        return {
            "id": user,
            "user_id": user,
            "frappe_user": user,
            "email": user,
            "role": role,
            "requested_role": None,
            "role_request_status": "not_required",
            "organization_id": None,
            "posko_id": None,
            "organizations": [],
            "poskos": [],
            "status": "active",
            **_capabilities(role),
        }

    memberships = _memberships(actor)
    assignments = _assignments(actor)

    role = _effective_role(actor)

    return {
        "id": actor.name,
        "user_id": user,
        "frappe_user": user,
        "email": _value(actor, "email", user),
        "role": role,

        # Pending request is never treated as effective role.
        "requested_role":
            _value(actor, "requested_role"),

        "role_request_status":
            _value(actor, "role_request_status"),

        "organization_id":
            _primary_organization(
                actor,
                memberships,
            ),

        "posko_id":
            _primary_posko(
                actor,
                assignments,
            ),

        "organizations": [
            {
                "organization_id":
                    row.get("organization"),
                "membership_role":
                    row.get("membership_role"),
                "status":
                    row.get("status"),
            }
            for row in memberships
        ],

        "poskos": [
            {
                "posko_id":
                    row.get("posko"),
                "assignment_role":
                    row.get("assignment_role"),
                "status":
                    row.get("status"),
            }
            for row in assignments
        ],

        "status":
            _value(actor, "status", "active"),

        **_capabilities(role),
    }


# Versi Kebijakan Privasi yang disetujui pendaftar (pages/kebijakan-privasi.html, 2026-10-26).
PRIVACY_POLICY_VERSION = "2026-10-26"


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=120, seconds=60)
def session_info():
    # guest-safe: the public header / auth.js loadSession() poll this on every
    # page load — return a plain Guest marker instead of a 403.
    if frappe.session.user in (None, "", "Guest"):
        return {"user": "Guest"}

    data = me()

    return {
        "user": data["frappe_user"],
        "full_name": (
            frappe.db.get_value("User", data["frappe_user"], "full_name")
            or data["frappe_user"]
        ),
        "rn_user_account": data["id"],
        "role": data["role"],
        "requested_role":
            data["requested_role"],
        "role_request_status":
            data["role_request_status"],
        "organization_id":
            data["organization_id"],
        "posko_id":
            data["posko_id"],
        "scope":
            data["scope"],
        "can_verify":
            data["can_verify"],
        "can_view_sensitive":
            data["can_view_sensitive"],
        "login_provider": "google" if _is_google_login(data["frappe_user"]) else "password",
        # 2026-10-25: a session that went through a Frappe-rendered page (e.g.
        # Google login) carries a CSRF token, and Frappe then refuses every
        # POST without it (HTTP 400: logout, member approval ...). Hand back the
        # token the session ALREADY has (never create one) so rn-frappe-client
        # can send it; same-origin only (CORS limits the site to rescue-net.online).
        "csrf_token": (frappe.session.data or {}).get("csrf_token") or None,
        "phone": _account_phone(data["frappe_user"]),
        # account menu in the header (2026-10-26): which settings to offer
        "is_system_manager": bool(is_system_manager()),
        "manages_org": _manages_org(data["id"]),
        # owner 10 Des 2026: menu teratas "Control Centre Organisasi" untuk pemilik/wakil/staf organisasi
        "org_command": _org_command(data["id"]),
        "peran_org": _peran_org(data["id"]),
        "supervises": _supervises(data["id"]),
        # 2026-11-24 (owner: menu pengelola/posko hanya untuk pengelola/admin): peran SUNGGUHAN, bukan Simulasi
        # Terbuka — penugasan posko disetujui atau keanggotaan organisasi pemilik/wakil/staf
        "runs_posko": _runs_posko(data["id"]),
        # 2026-11-24: pemilik organisasi tertutup wajib 2FA -> "setup" / "verify" / None
        "twofa_required": _twofa_required(),
        # 2026-11-09: akun lama / login Google belum pernah menyetujui Kebijakan Privasi -> header minta sekali
        "privacy_consent_needed": bool(data["id"]) and not frappe.db.get_value(
            "RN User Account", data["id"], "privacy_consent_at"),
    }


@frappe.whitelist(methods=["POST"])
def accept_privacy():
    """Catat persetujuan Kebijakan Privasi untuk akun yang login (login Google / akun lama)."""
    # 2026-11-17 (owner: login Google selalu ditanya privasi lagi): untuk System Manager rn_actor()
    # tidak membawa nama akun RN -> dulu selalu {"ok": False} dan persetujuan tak pernah tersimpan.
    # Cari akun RN dari user yang login, sama seperti session_info (privacy_consent_needed).
    actor = rn_actor()
    name = (actor or {}).get("name") or frappe.db.get_value(
        "RN User Account", {"frappe_user": frappe.session.user}, "name")
    if not name or frappe.session.user in (None, "", "Guest"):
        return {"ok": False}
    frappe.db.set_value("RN User Account", name, {
        "privacy_consent_at": now_datetime(), "privacy_policy_version": PRIVACY_POLICY_VERSION})
    return {"ok": True, "version": PRIVACY_POLICY_VERSION}


def _twofa_required():
    try:
        from rescue_net.api_twofa import required_state
        return required_state()
    except Exception:
        return None


def _manages_org(user_account):
    """Owner of an approved organisation membership (Persetujuan Anggota)."""
    if not user_account:
        return False
    return bool(frappe.db.exists("RN Organization Membership", {
        "user_account": user_account, "membership_role": "owner", "status": "approved"}))


def _org_command(user_account):
    """Pemilik/wakil/staf organisasi yang disetujui (boleh membuka Control Centre Organisasi)."""
    if not user_account:
        return False
    return bool(frappe.db.exists("RN Organization Membership", {
        "user_account": user_account, "membership_role": ["in", ["owner", "deputy", "staff"]], "status": "approved"}))


def _peran_org(user_account):
    """Peran tertinggi di keanggotaan organisasi yang disetujui: owner > deputy > staff ('' bila tidak ada).
    Owner 11 Des 2026: lencana DMS menampilkan Pengurus Organisasi / Wakil Pengurus / Staf Organisasi."""
    if not user_account:
        return ""
    peran = set(frappe.get_all("RN Organization Membership", filters={
        "user_account": user_account, "status": "approved",
        "membership_role": ["in", ["owner", "deputy", "staff"]]}, pluck="membership_role"))
    for r in ("owner", "deputy", "staff"):
        if r in peran:
            return r
    return ""


def _supervises(user_account):
    """Supervisor / komandan / koordinator: penugasan posko berperan coordinator (owner 10 Des 2026)."""
    if not user_account:
        return False
    return bool(frappe.db.exists("RN Posko Assignment", {"user_account": user_account, "status": "approved",
                                                         "assignment_role": "coordinator"}))


def _runs_posko(user_account):
    if not user_account:
        return False
    if frappe.db.exists("RN Posko Assignment", {"user_account": user_account, "status": "approved"}):
        return True
    return bool(frappe.db.exists("RN Organization Membership", {
        "user_account": user_account, "status": "approved", "membership_role": ["in", ["owner", "deputy", "staff"]]}))


def _is_google_login(user):
    from rescue_net.services.reporter import is_google_login

    return is_google_login(user)


def _account_phone(user):
    from rescue_net.services.reporter import account_phone, normalize_phone

    return normalize_phone(account_phone(user))


@frappe.whitelist(allow_guest=True)
@rate_limit(limit=120, seconds=60)
def social_login_url(provider="google", redirect_to=None):
    """Real Google/other-provider "Login/Daftar" URL for a custom login page
    like auth.html to redirect to. `frappe.integrations.oauth2_logins.
    login_via_<provider>` is only the OAuth CALLBACK (it requires a `code`
    Google hasn't sent yet) — linking a button straight to it always 500s.
    The actual entry point is Google's own consent screen, built here from
    the site's configured Social Login Key exactly like Frappe's stock
    /login page does."""
    from frappe.utils.oauth import get_oauth2_authorize_url

    provider = (provider or "google").strip().lower()
    key = frappe.db.get_value(
        "Social Login Key", provider,
        ["name", "enable_social_login", "client_id"], as_dict=True,
    )
    if not key or not key.enable_social_login or not key.client_id:
        return {"available": False,
                "reason": "Login %s belum dikonfigurasi di server." % provider}

    try:
        url = get_oauth2_authorize_url(provider, redirect_to or "/rescue-net/pages/auth.html")
    except Exception:
        frappe.log_error(frappe.get_traceback(), "social_login_url")
        return {"available": False, "reason": "Gagal membangun URL login %s." % provider}

    return {"available": True, "url": url}


# ---------------------------------------------------------------------------
# DMS (disastermanagement.online) — login Google lewat RN lalu serah sesi ke domain DMS.
# Ming Ming 2026-11-23 (owner: "krn pake login RN, kok login google nya nggak ada?").
# Masalah: callback Google RN selalu di rescue-net.online, jadi cookie sesi jatuh di domain RN, bukan DMS.
# Alur: (1) halaman login DMS minta dms_sso_google_url (lewat proxy CT202) -> cookie nonce di domain DMS +
# URL Google yang kembali ke dms_sso_start di rescue-net.online; (2) dms_sso_start (sudah login di RN)
# membuat tiket sekali pakai 120 dtk terikat hash nonce, lalu redirect ke DMS ?sso=tiket; (3) DMS memanggil
# dms_sso_claim (lewat proxy CT202, membawa cookie nonce) -> login_as di domain DMS.
# Tiket: acak 40 huruf, sekali pakai (SET NX), harus cocok dengan nonce browser yang sama (cegah login CSRF).
# ---------------------------------------------------------------------------
DMS_ORIGIN = "https://disastermanagement.online"
_DMS_NEXT_RE = re.compile(r"^[a-z0-9-]+\.html(\?[^\s\\#]*)?(#[^\s\\]*)?$", re.I)


def _dms_safe_next(next_page):
    value = (next_page or "").strip()
    return value if value and _DMS_NEXT_RE.match(value) and not value.startswith("dms-login") else ""


def _sha(value):
    import hashlib

    return hashlib.sha256((value or "").encode()).hexdigest()


def _dms_login_url(**params):
    from urllib.parse import urlencode

    params = {k: v for k, v in params.items() if v}
    return DMS_ORIGIN + "/rescue-net/pages/dms-login.html" + ("?" + urlencode(params) if params else "")


@frappe.whitelist(allow_guest=True, methods=["GET"])
@rate_limit(limit=30, seconds=60)
def dms_sso_google_url(next=None):
    """Dipanggil halaman login DMS lewat proxy CT202: cookie nonce jatuh di domain DMS."""
    from urllib.parse import urlencode

    nonce = frappe.generate_hash(length=32)
    frappe.local.cookie_manager.set_cookie(
        "dms_sso_nonce", nonce, max_age=600, httponly=True, secure=True, samesite="Lax"
    )
    # nginx rescue-net.online hanya meneruskan API lewat awalan /rescue-net-frappe (tanpa awalan = 404)
    start = frappe.utils.get_url("/rescue-net-frappe/api/method/rescue_net.api_auth.dms_sso_start") + "?" + urlencode(
        {"next": _dms_safe_next(next), "n": _sha(nonce)}
    )
    return social_login_url("google", start)


@frappe.whitelist(allow_guest=True, methods=["GET"])
@rate_limit(limit=30, seconds=60)
def dms_sso_start(next=None, n=None):
    """Callback sesudah login Google di rescue-net.online: buat tiket lalu kembali ke DMS."""
    safe_next = _dms_safe_next(next)
    nonce_hash = (n or "").strip().lower()
    user = frappe.session.user
    if user in (None, "", "Guest") or not re.fullmatch(r"[0-9a-f]{64}", nonce_hash):
        location = _dms_login_url(next=safe_next, sso_error="1")
    else:
        ticket = frappe.generate_hash(length=40)
        frappe.cache.set_value("dms_sso:" + ticket, {"user": user, "n": nonce_hash}, expires_in_sec=120)
        location = _dms_login_url(sso=ticket, next=safe_next)
    frappe.local.response["type"] = "redirect"
    frappe.local.response["location"] = location


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=20, seconds=60)
def dms_sso_claim(ticket=None):
    """Tukar tiket sekali pakai menjadi sesi di domain yang memanggil (DMS lewat proxy CT202)."""
    ticket = (ticket or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{20,64}", ticket):
        frappe.throw("Tiket login tidak valid.", frappe.AuthenticationError)
    key = "dms_sso:" + ticket
    # sekali pakai: hanya satu permintaan yang menang
    if not frappe.cache.set(frappe.cache.make_key("dms_sso_used:" + ticket), 1, nx=True, ex=300):
        frappe.throw("Tiket login sudah dipakai.", frappe.AuthenticationError)
    data = frappe.cache.get_value(key)
    frappe.cache.delete_value(key)
    nonce = (frappe.request.cookies.get("dms_sso_nonce") if frappe.request else None) or ""
    if not data or not nonce or _sha(nonce) != data.get("n"):
        frappe.throw("Tiket login kedaluwarsa atau bukan dari browser ini. Ulangi login Google.", frappe.AuthenticationError)
    user = data.get("user")
    if not user or not frappe.db.get_value("User", user, "enabled"):
        frappe.throw("Akun tidak aktif.", frappe.AuthenticationError)
    frappe.local.login_manager.login_as(user)
    frappe.local.cookie_manager.delete_cookie("dms_sso_nonce")
    return {"user": user}


def _check_password_strength(password):
    if len(password or "") < 8:
        frappe.throw("Password minimal 8 karakter.")

    if not re.search(r"[A-Z]", password):
        frappe.throw("Password harus mengandung minimal 1 huruf besar.")

    if not re.search(r"[0-9]", password):
        frappe.throw("Password harus mengandung minimal 1 angka.")

    # uji S16 2026-10-26: Frappe's own strength check then failed in English
    # ("This is similar to a commonly used password") — say it first, plainly
    if int(frappe.db.get_single_value("System Settings", "enable_password_policy") or 0):
        from frappe.utils.password_strength import test_password_strength
        need = int(frappe.db.get_single_value("System Settings", "minimum_password_score") or 0)
        if need and int((test_password_strength(password) or {}).get("score") or 0) < need:
            frappe.throw("Kata sandi terlalu mudah ditebak (mirip kata sandi umum, mis. 'Nama12345'). "
                         "Gabungkan beberapa kata yang tidak umum dengan angka, mis. 'Banjir-Meulaboh-27'.")


@frappe.whitelist(allow_guest=True)
@rate_limit(key="email", limit=6, seconds=60 * 60)
def register(
    full_name=None,
    email=None,
    phone=None,
    password=None,
    role=None,
    consent_verification=0,
    reference_name=None,
    reference_relation=None,
    reference_contact=None,
    reporter_agency=None,
    reporter_position=None,
    reporter_area=None,
    privacy_consent=0,
):
    """Public self-service signup used by pages/auth.html (Daftar tab).

    Creates a Frappe Website User + an RN User Account with the chosen
    role parked as a pending request. Does not grant any operational
    role by itself. `consent_verification` is an honest opt-in signal
    (not itself a verification) shown to reviewers in the approval queue
    (`api_verification.approval_item_detail`, kind="user").

    A registrant who opts in may freely name their own reference/character
    witness (RT chief, school principal, any known public figure — NOT
    restricted to the pre-registered `RN Verifier Profile` network) as an
    `RN User Reference` row for a reviewer to actually contact. This is a
    claim by the registrant, not itself a confirmed verification.
    """
    full_name = (full_name or "").strip()
    email = (email or "").strip().lower()
    phone = (phone or "").strip() or None
    role_key = (role or "relawan").strip().lower()
    consent_verification = 1 if str(consent_verification).lower() in ("1", "true", "yes", "on") else 0
    reference_name = (reference_name or "").strip() or None
    reference_relation = (reference_relation or "").strip() or None
    reference_contact = (reference_contact or "").strip() or None

    if not full_name or not email or not password:
        frappe.throw("Nama lengkap, email, dan password wajib diisi.")

    # Persetujuan penggunaan data pribadi (Kebijakan Privasi) wajib dicentang.
    if str(privacy_consent).strip().lower() not in ("1", "true", "yes", "on"):
        frappe.throw("Persetujuan penggunaan data pribadi (Kebijakan Privasi) wajib dicentang.")

    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        frappe.throw("Format email tidak valid.")

    _check_password_strength(password)

    if role_key not in PUBLIC_SIGNUP_ROLES:
        role_key = "relawan"

    reporter_agency = (reporter_agency or "").strip()[:140] or None
    reporter_position = (reporter_position or "").strip()[:140] or None
    reporter_area = (reporter_area or "").strip()[:140] or None
    if role_key == "pelapor" and not (reporter_agency and reporter_position):
        frappe.throw("Pelapor terverifikasi wajib mengisi instansi/kelompok dan jabatan/peran.")
    if role_key != "pelapor":
        reporter_agency = reporter_position = reporter_area = None

    if frappe.db.exists("User", email):
        frappe.throw("Email sudah terdaftar. Silakan masuk.")

    parts = full_name.split(" ", 1)
    first_name = parts[0]
    last_name = parts[1] if len(parts) > 1 else ""

    user = frappe.get_doc(
        {
            "doctype": "User",
            "email": email,
            "first_name": first_name,
            "last_name": last_name,
            "mobile_no": phone,
            "send_welcome_email": 0,
            "user_type": "Website User",
            "new_password": password,
        }
    )
    user.flags.ignore_permissions = True
    user.insert(ignore_permissions=True)

    try:
        account = frappe.get_doc(
            {
                "doctype": "RN User Account",
                "frappe_user": user.name,
                "title": full_name,
                "username": email.split("@")[0],
                "email": email,
                "phone": phone,
                "role": "",
                "requested_role": role_key,
                "role_request_status": "pending",
                # Aktif langsung supaya pendaftar bisa masuk & memakai akunnya; peran
                # operasional tetap menunggu persetujuan (role kosong = viewer).
                # Pelapor terverifikasi baru aktif setelah disetujui (reporter.activate).
                "status": "pending_verification" if role_key == "pelapor" else "active",
                "consent_verification": consent_verification,
                "privacy_consent_at": now_datetime(),
                "privacy_policy_version": PRIVACY_POLICY_VERSION,
                "reporter_agency": reporter_agency,
                "reporter_position": reporter_position,
                "reporter_area": reporter_area,
            }
        )
        account.flags.ignore_permissions = True
        account.insert(ignore_permissions=True)
    except Exception:
        frappe.db.rollback()
        frappe.log_error(
            frappe.get_traceback(),
            "rescue_net.api_auth.register",
        )
        frappe.throw(
            "Pendaftaran gagal saat membuat profil Rescue-Net. "
            "Silakan coba lagi."
        )

    has_reference = bool(consent_verification and reference_name)
    if has_reference:
        try:
            ref = frappe.get_doc({
                "doctype": "RN User Reference",
                "user_account": account.name,
                "reference_name": reference_name,
                "reference_relation": reference_relation,
                "reference_contact": reference_contact,
                "status": "pending",
            })
            ref.flags.ignore_permissions = True
            ref.insert(ignore_permissions=True)
        except Exception:
            # Non-fatal: the account itself is already valid. Don't fail
            # the whole registration over an optional reference note.
            frappe.log_error(frappe.get_traceback(), "rescue_net.api_auth.register reference")
            has_reference = False

    frappe.db.commit()

    return {
        "ok": True,
        "email": email,
        "requested_role": role_key,
        "role_request_status": "pending",
        "reference_saved": has_reference,
        "message": (
            "Akun dibuat. Anda bisa langsung masuk; "
            "peran " + role_key + " menunggu verifikasi."
        ),
    }


@frappe.whitelist()
@rate_limit(limit=6, seconds=60 * 60)
def change_password(old_password=None, new_password=None):
    """Self-service password change on the Setting page — any logged-in
    user, own account only. Verifies `old_password` against the stored
    hash first (frappe.utils.password.check_password already raises
    frappe.AuthenticationError on mismatch); other active sessions for
    this user are logged out, current one is kept.
    """
    from frappe.utils.password import check_password, update_password

    user = _require_login()

    if not old_password or not new_password:
        frappe.throw("Password lama dan password baru wajib diisi.")

    check_password(user, old_password)
    _check_password_strength(new_password)

    update_password(user, new_password, logout_all_sessions=True)

    return {"ok": True, "message": "Password berhasil diubah."}


@frappe.whitelist()
def admin_list_users(search=None):
    """System Manager only — user picker for the admin reset-password
    tool. Excludes Administrator/service accounts and Guest. Also
    resolves each user's organization (same precedence as
    `_primary_organization`: direct `RN User Account.organization` field
    first, else the first approved `RN Organization Membership` row) so
    the frontend can offer an optional organization filter — optional
    because plenty of accounts (individual volunteers/donors) have none.
    """
    if not is_system_manager():
        frappe.throw("Hanya System Manager.", frappe.PermissionError)

    # No user_type restriction: most Rescue-Net accounts are "Website User"
    # (register() creates them that way) — filtering to "System User" here
    # left the picker showing almost nobody. "Guest" is Frappe's built-in
    # placeholder row (always present, not a real login) — exclude it too.
    filters = {"enabled": 1, "name": ("not in", ["Administrator", "Guest"])}
    or_filters = None
    search = (search or "").strip()
    if search:
        or_filters = [
            ["name", "like", f"%{search}%"],
            ["full_name", "like", f"%{search}%"],
        ]

    users = frappe.get_all(
        "User",
        filters=filters,
        or_filters=or_filters,
        fields=["name", "full_name"],
        order_by="full_name asc",
        limit_page_length=500,
    )

    if not users:
        return {"users": [], "organizations": []}

    user_names = [u.name for u in users]

    accounts = frappe.get_all(
        "RN User Account",
        filters={"frappe_user": ("in", user_names)},
        fields=["name", "frappe_user", "organization"],
    )
    account_by_user = {a.frappe_user: a for a in accounts}

    membership_org = {}
    account_names = [a.name for a in accounts]
    if account_names:
        for m in frappe.get_all(
            "RN Organization Membership",
            filters={"user_account": ("in", account_names), "status": "approved"},
            fields=["user_account", "organization"],
        ):
            membership_org.setdefault(m.user_account, m.organization)

    org_id_by_user = {}
    for user_name, account in account_by_user.items():
        org_id_by_user[user_name] = account.organization or membership_org.get(account.name)

    org_ids = sorted({v for v in org_id_by_user.values() if v})
    org_title = {}
    if org_ids:
        for o in frappe.get_all(
            "RN Organization",
            filters={"name": ("in", org_ids)},
            fields=["name", "title"],
        ):
            org_title[o.name] = o.title or o.name

    rows = [
        {
            "name": u.name,
            "full_name": u.full_name,
            "organization_id": org_id_by_user.get(u.name),
            "organization_title": org_title.get(org_id_by_user.get(u.name)),
        }
        for u in users
    ]

    organizations = [
        {"id": oid, "title": org_title.get(oid, oid)}
        for oid in org_ids
    ]

    return {"users": rows, "organizations": organizations}


@frappe.whitelist()
@rate_limit(limit=20, seconds=60 * 60)
def admin_reset_password(user=None, new_password=None):
    """System Manager only — force-set another user's password (lost
    password / support request), skipping the old-password check that
    `change_password` requires for a self-service change. All of the
    target user's existing sessions are logged out so they must
    re-authenticate with the new password."""
    from frappe.utils.password import update_password

    if not is_system_manager():
        frappe.throw("Hanya System Manager.", frappe.PermissionError)

    user = (user or "").strip()
    if not user or user == "Administrator":
        frappe.throw("User tidak valid.")

    if not frappe.db.exists("User", user):
        frappe.throw("User tidak ditemukan.")

    _check_password_strength(new_password)

    update_password(user, new_password, logout_all_sessions=True)

    frappe.logger().info(
        f"[admin_reset_password] password direset oleh {frappe.session.user} untuk {user}"
    )

    return {"ok": True, "message": "Password user berhasil direset."}


# ---------------------------------------------------------------------------
# Landing after login (owner 2026-10-19): open the user's own posko page and
# only offer the disasters this user is handling, newest first.
# ---------------------------------------------------------------------------
_POSKO_PAGE = {
    "logistics": "posko-logistik.html", "medical": "posko-medis-detail.html",
    "shelter": "shelter-detail.html", "kitchen": "dapur-umum.html",
    "transport": "posko-distribusi.html", "collection_hub": "posko-logistik.html",
    # audit 2026-11-12: papan alat/komunikasi/relawan/SAR adalah papan lintas posko tanpa pengaturan posko sendiri ->
    # pengelola jenis ini mendarat di Kelola Posko (pengaturan + antrean posko itu).
    # owner 2026-11-13: posko alat kerja -> Recovery Program & Alat Kerja, panel Pengaturan Alat Kerja
    "equipment": "alat-kerja.html#pengaturan", "communication": "kelola-posko.html",
    "volunteer": "kelola-posko.html", "sar": "kelola-posko.html",
}


def _short_event(name):
    return str(name or "").replace("disaster_events:", "")


def _program_landing(actor, latest=None):
    """Initiator of a donation/special program without an own posko (e.g. LAZISMU) lands straight on
    that program's management view (owner 2026-11-08). Newest active program first, preferring the
    disaster the user is busy with."""
    rows = frappe.get_all("RN Donor Program",
                          filters={"created_by_user": actor.name, "status": ["not in", ["cancelled", "completed"]]},
                          fields=["name", "disaster_event", "status"], order_by="modified desc", limit_page_length=20)
    if not rows:
        return None
    pick = next((r for r in rows if latest and _short_event(r.disaster_event) == latest), rows[0])
    from urllib.parse import quote
    ev = _short_event(pick.disaster_event) if pick.disaster_event else None
    return ("program-khusus.html?program=" + quote(pick.name, safe="") +
            ("&event=" + quote(ev, safe="") if ev else "") + "&kelola=1")


def _closed_org_command(actor):
    """Organisasi tertutup (privacy_mode=closed) yang dipimpin pengguna ini sebagai pemilik/wakil (admin/pusat),
    paling atas dulu (tanpa induk). None bila tidak ada."""
    rows = frappe.get_all("RN Organization Membership",
                          filters={"user_account": actor.name, "status": "approved",
                                   "membership_role": ["in", ["owner", "deputy"]]},
                          pluck="organization")
    if not rows:
        return None
    orgs = frappe.get_all("RN Organization",
                          filters={"name": ["in", rows], "privacy_mode": "closed",
                                   "status": ["not in", ["rejected", "suspended"]]},
                          fields=["name", "parent_organization"])
    if not orgs:
        return None
    orgs.sort(key=lambda o: (1 if o.get("parent_organization") else 0, rows.index(o.name)))
    return orgs[0].name


@frappe.whitelist()
def my_landing():
    """{href, posko, events[]} for the logged-in user. `events` = disasters of
    the user's poskos (own + organisation), newest first; `href` = the page of
    the user's own posko (by posko type) on the newest disaster, else the
    organisation page, else None (stay on the normal home page)."""
    from rescue_net.access_policy import is_system_manager, rn_actor
    from rescue_net.api_offline import _my_poskos
    from rescue_net.services.drill import drill_event_names

    user = frappe.session.user
    if not user or user == "Guest":
        return {"logged_in": False}
    actor = rn_actor(required=False)
    if not actor or not actor.get("name"):
        # audit 2026-11-12: super admin tanpa akun RN -> Bencana Aktif (Control Centre), bukan beranda
        return {"logged_in": True, "events": [], "href": "bencana-aktif.html" if is_system_manager() else None}

    own = []
    if actor.get("posko"):
        own.append(actor.posko)
    own += frappe.get_all("RN Posko Assignment",
                          filters={"user_account": actor.name, "status": "approved"},
                          pluck="posko", order_by="modified desc")
    own = [p for p in dict.fromkeys(own) if p and frappe.db.exists("RN Posko", p)]
    poskos = list(dict.fromkeys(own + _my_poskos(actor)))

    from rescue_net.control_centre.common import posko_served_events

    drills = set() if is_system_manager() else drill_event_names()
    served = {p: posko_served_events(p) for p in poskos}   # a posko can serve several disasters
    ev_names = []
    for p in poskos:
        for ev in served[p]:
            if ev and ev not in drills and ev not in ev_names:
                ev_names.append(ev)
    events = frappe.get_all("RN Disaster Event", filters={"name": ["in", ev_names]},
                            fields=["name", "title", "event_status", "started_at", "severity"]) if ev_names else []
    active = [e for e in events if str(e.event_status or "").lower() in ("active", "aktif")]
    events = active or events                     # the disasters being handled now
    events.sort(key=lambda e: str(e.started_at or ""), reverse=True)
    out_events = [{"id": _short_event(e.name), "title": e.title, "severity": e.severity,
                   "started_at": e.started_at} for e in events]
    latest = out_events[0]["id"] if out_events else None

    href, posko_info = None, None
    cc_org = _closed_org_command(actor)
    if cc_org:
        # owner 10 Des 2026: admin/pusat organisasi tertutup (mis. BNPB) langsung ke Control Centre Organisasi
        from urllib.parse import quote
        href = "cc-organisasi.html?org=" + quote(cc_org, safe="")
    elif _supervises(actor.name):
        # owner 10 Des 2026: supervisor/komandan/koordinator -> papan semua posko di bawah kendalinya
        href = "supervisi.html"
    elif own:
        # the user's own posko on the newest disaster it serves
        serves = {p: [_short_event(e) for e in served[p]] for p in own}
        primary = next((p for p in own if latest in serves[p]), own[0])
        row = frappe.db.get_value("RN Posko", primary, ["name", "title", "posko_type"], as_dict=True)
        page = _POSKO_PAGE.get(str(row.posko_type or "").lower(), "posko-detail.html")
        ev = latest if latest in serves[primary] else (serves[primary][0] if serves[primary] else latest)
        from urllib.parse import quote
        page, _, frag = page.partition("#")
        href = page + "?id=" + quote(primary, safe="") + ("&event=" + quote(ev, safe="") if ev else "") + ("#" + frag if frag else "")
        posko_info = {"name": row.name, "title": row.title, "posko_type": row.posko_type}
    else:
        href = _program_landing(actor, latest)
    # audit 2026-11-12 (owner: "ketika login halaman pertama pengaturan posko sendiri, spt relawan"):
    # pengelola posko lewat organisasi -> Kelola Posko (1 posko langsung terbuka, >1 pilih); relawan -> Relawan Saya.
    if not href and not own:
        try:
            from rescue_net.api_posko_manage import _managed
            if _managed(actor):
                href = "kelola-posko.html"
        except Exception:
            frappe.log_error(frappe.get_traceback(), "my_landing kelola posko")
    if not href and not own and frappe.db.exists("RN Volunteer Profile", {
            "user_account": actor.name, "availability_status": ["!=", "unavailable"]}):
        href = "management-relawan.html#saya"
    if not href and not own and frappe.db.exists("RN Resource Profile", {"owner_type": "individual", "owner_id": actor.name}):
        href = "alat-kerja.html#pengaturan"  # owner 2026-11-13: pemilik alat langsung ke Pengaturan Alat Kerja
    if not href and is_system_manager():
        href = "bencana-aktif.html"
    if not href and not own and actor.get("organization"):
        from urllib.parse import quote
        href = ("organisasi-posko.html?org=" + quote(actor.organization, safe="") +
                ("&event=" + quote(latest, safe="") if latest else ""))

    return {"logged_in": True, "href": href, "posko": posko_info, "events": out_events, "latest_event": latest}


@frappe.whitelist(allow_guest=True)
def account_status():
    """Audit 2026-11-11 (T3/T4): bedakan 'belum login', 'login tapi akun Rescue-Net
    belum ada / belum aktif', dan super admin — session_info melempar error untuk
    akun tanpa RN User Account aktif sehingga halaman salah mengira belum login.
    Hanya data milik penanya sendiri."""
    user = frappe.session.user
    if not user or user == "Guest":
        return {"logged_in": False}
    sm = bool(is_system_manager())
    acc = frappe.db.get_value(
        "RN User Account", {"frappe_user": user}, ["name", "status"], as_dict=True, order_by="modified desc"
    )
    rn_status = (acc or {}).get("status") or "none"
    return {
        "logged_in": True,
        "user": user,
        "is_system_manager": sm,
        "rn_status": rn_status,
        "registered": sm or rn_status == "active",
    }


# ---- Lupa password lewat email (owner 2026-12-01) ----
# Halaman /update-password bawaan Frappe tidak terbuka di domain publik (nginx hanya
# meneruskan rescue_net.api_*), jadi tautan reset mengarah ke pages/reset-password.html.
# Kunci disimpan dengan format yang sama dengan Frappe (User.reset_password_key = sha256).
RESET_LINK_TTL_SEC = 60 * 60


def _kirim_langsung(to, subject, html):
    """Kirim email lewat Email Account keluar bawaan memakai smtplib.
    Antrean email Frappe di RN gagal menyusun HTML (backend tanpa sites/assets -> bundled_asset None)."""
    import smtplib
    from email.message import EmailMessage

    name = frappe.db.get_value("Email Account", {"enable_outgoing": 1, "default_outgoing": 1}, "name")
    acc = frappe.get_doc("Email Account", name)
    m = EmailMessage()
    m["From"] = f"{acc.email_account_name or 'Rescue-Net'} <{acc.email_id}>"
    m["To"] = to
    m["Subject"] = subject
    m.set_content(re.sub(r"<[^>]+>", "", html.replace("</p>", "\n\n")))
    m.add_alternative(html, subtype="html")
    port = int(acc.smtp_port or 587)
    if acc.use_ssl_for_outgoing or port == 465:
        srv = smtplib.SMTP_SSL(acc.smtp_server, port, timeout=20)
    else:
        srv = smtplib.SMTP(acc.smtp_server, port, timeout=20)
        if acc.use_tls:
            srv.starttls()
    srv.login(acc.login_id or acc.email_id, acc.get_password())
    srv.send_message(m)
    srv.quit()


def _sha256(text):
    import hashlib

    return hashlib.sha256((text or "").encode()).hexdigest()


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=10, seconds=60 * 60)
def lupa_password(email=None):
    """Kirim tautan buat password baru ke email (owner: beri tahu bila email tidak terdaftar)."""
    pesan = {"ok": True, "message": "Tautan untuk membuat password baru sudah dikirim ke email Anda."}
    email = (email or "").strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 140:
        return {"ok": False, "message": "Format email tidak valid."}
    # owner 2026-12-01: tampilkan "Email tidak terdaftar" (dibatasi rate limit 10/jam per IP)
    terdaftar = frappe.db.get_value("User", {"email": email, "enabled": 1}, "name")
    if not terdaftar or terdaftar in ("Administrator", "Guest"):
        return {"ok": False, "message": "Email tidak terdaftar."}
    if not frappe.db.exists("Email Account", {"enable_outgoing": 1, "default_outgoing": 1}):
        return {"ok": False, "message": "Layanan email Rescue-Net belum aktif, jadi tautan reset belum bisa dikirim. "
                                        "Hubungi admin untuk reset password."}
    try:
        user = frappe.db.get_value("User", {"email": email, "enabled": 1}, "name")
        if not user or user in ("Administrator", "Guest"):
            return pesan
        key = frappe.generate_hash(length=40)
        frappe.db.set_value("User", user, {
            "reset_password_key": _sha256(key),
            "last_reset_password_key_generated_on": now_datetime(),
        }, update_modified=False)
        link = frappe.utils.get_url("/rescue-net/pages/reset-password.html?key=" + key)
        nama = frappe.db.get_value("User", user, "full_name") or user
        _kirim_langsung(
            frappe.db.get_value("User", user, "email") or user,
            "Rescue-Net: buat password baru",
            (
                f"<p>Halo {frappe.utils.escape_html(nama)},</p>"
                "<p>Ada permintaan membuat password baru untuk akun Rescue-Net Anda. "
                f"Klik tautan berikut (berlaku 1 jam):</p><p><a href=\"{link}\">{link}</a></p>"
                "<p>Jika Anda tidak meminta ini, abaikan email ini; password lama tetap berlaku.</p>"
            ),
        )
    except Exception:
        frappe.clear_messages()
        frappe.log_error(title="RN lupa_password gagal", message=frappe.get_traceback())
        return {"ok": False, "message": "Gagal mengirim email. Coba lagi nanti atau hubungi admin."}
    return pesan


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=10, seconds=60 * 60)
def reset_password_key(key=None, new_password=None):
    """Simpan password baru memakai kunci dari email lupa password."""
    from frappe.utils import get_datetime
    from frappe.utils.password import update_password

    key = (key or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{20,64}", key):
        frappe.throw("Tautan tidak valid. Minta tautan baru dari halaman Masuk.")
    row = frappe.db.get_value("User", {"reset_password_key": _sha256(key)},
                              ["name", "enabled", "last_reset_password_key_generated_on"], as_dict=True)
    if not row or not row.enabled:
        frappe.throw("Tautan tidak valid atau sudah dipakai. Minta tautan baru dari halaman Masuk.")
    dibuat = row.last_reset_password_key_generated_on
    if not dibuat or (now_datetime() - get_datetime(dibuat)).total_seconds() > RESET_LINK_TTL_SEC:
        frappe.throw("Tautan sudah kedaluwarsa (lebih dari 1 jam). Minta tautan baru dari halaman Masuk.")
    _check_password_strength(new_password)
    update_password(row.name, new_password, logout_all_sessions=True)
    frappe.db.set_value("User", row.name, "reset_password_key", "", update_modified=False)
    return {"ok": True, "message": "Password baru tersimpan. Silakan masuk."}
