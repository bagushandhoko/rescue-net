app_name = "rescue_net"
app_title = "Rescue-Net"
app_publisher = "Rescue-Net"
app_description = "Rescue-Net shadow migration app"
app_email = "bagushandhoko@gmail.com"
app_license = "Apache-2.0"

# Mode latihan (10g): tamu tidak bisa membuka event/posko latihan lewat id eksplisit
before_request = [
    "rescue_net.services.drill.before_request",
    # 2FA wajib pemilik organisasi tertutup (owner 2026-11-24)
    "rescue_net.api_twofa.before_request",
]
on_session_creation = ["rescue_net.api_twofa.on_session_creation"]
after_request = ["rescue_net.services.sim_scrub.after_request"]

# Rescue-Net authenticated identity bridge
on_login = [
    "rescue_net.identity_bridge.handle_identity_on_login",
    # Mode Operasional Riil: akun demo tidak bisa masuk (owner 2026-11-09)
    "rescue_net.services.drill.block_demo_login",
]

after_install = [
    "rescue_net.federation.outbox.initialize",
    "rescue_net.setup.normalization_defaults.install_defaults",
    "rescue_net.setup.unit_conversion_defaults.install_defaults",
    "rescue_net.setup.org_brand_defaults.install_defaults",
    "rescue_net.setup.membership_defaults.install_defaults",
    "rescue_net.setup.verifier_defaults.install_defaults",
    "rescue_net.setup.rehab_forum_defaults.install_defaults",
    "rescue_net.setup.tender_defaults.install_defaults",
    "rescue_net.setup.notification_defaults.install_defaults",
]

# Frappe core's own backup jobs (dropbox/S3/Google Drive) are all no-ops
# unless that cloud storage is configured — this site had none, so zero
# backups were ever taken. See rescue_net.setup.db_backup for the caveats
# (still same host volume, not genuine off-box backup).
scheduler_events = {
    "cron": {
        "*/10 * * * *": [
            "rescue_net.services.early_warning.fetch_and_process",
            # Owner 10 Des 2026: centang otomatis rencana kerja posko/shelter tanpa menunggu rencana dibuka.
            "rescue_net.api_org_cc.action_plan_auto_sync_all",
        ],
        # Dipindah dari 00:00 ke 11:30 (owner 2026-10-11: Aspire kadang dimatikan malam).
        "30 11 * * *": [
            "rescue_net.setup.db_backup.run_daily_backup",
        ],
    },
    "hourly": [
        "rescue_net.ai.queue.process_pending",
        "rescue_net.api_presence.close_stale_presence",
        "rescue_net.services.sms.sweep_failed_whatsapp",
        "rescue_net.donor_program.kitabisa.refresh_stale",
    ],
    "daily": [
        "rescue_net.ai.budget.purge_usage_logs",
        "rescue_net.services.expiry.daily_expiry_notify",
        "rescue_net.services.event_merge.daily_scan",
        "rescue_net.services.endorsement.expire_overdue",
    ],
}

# Re-seed the editable rule tables after every migrate. All installers are
# idempotent — they skip any row whose name already exists (org_brand_defaults
# also skips any org whose brand_color was set by hand in Desk).
after_migrate = [
    "rescue_net.setup.normalization_defaults.install_defaults",
    "rescue_net.setup.unit_conversion_defaults.install_defaults",
    "rescue_net.setup.org_brand_defaults.install_defaults",
    "rescue_net.setup.membership_defaults.install_defaults",
    "rescue_net.setup.verifier_defaults.install_defaults",
    "rescue_net.setup.rehab_forum_defaults.install_defaults",
    "rescue_net.setup.tender_defaults.install_defaults",
    "rescue_net.setup.notification_defaults.install_defaults",
]

# Keep the allowlist in federation.policy. Hooks only cover participating types.
doc_events = {
    doctype: {
        "before_validate": "rescue_net.federation.outbox.before_validate",
        "after_insert": "rescue_net.federation.outbox.record",
        "on_update": "rescue_net.federation.outbox.record",
    }
    for doctype in (
        "RN Disaster Event", "RN Posko", "RN Logistic Need", "RN Aid Offer",
        "RN Distribution Flow", "RN Admin Area",
    )
}
