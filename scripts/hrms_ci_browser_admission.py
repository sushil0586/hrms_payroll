"""Bounded, synthetic-only GitHub browser admission. Raw artifacts stay on runner."""
import contextlib
from datetime import date, datetime, timezone
import io
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("DJANGO_SETTINGS_MODULE") == "config.settings.base"
assert os.environ.get("POSTGRES_HOST") == "127.0.0.1"
assert os.environ.get("POSTGRES_DB") == "hrms_ci_admission"
assert os.environ.get("POSTGRES_USER") == "hrms_ci_admission"
assert os.environ.get("REDIS_URL") == "redis://127.0.0.1:6379/0"
assert os.environ.get("HRMS_API_BASE_URL") == "http://127.0.0.1:8999/api/v1"
assert os.environ.get("PLAYWRIGHT_BASE_URL") == "http://127.0.0.1:3100"
assert os.environ.get("HRMS_ENABLE_DEMO_DATA") == "false"
for key in ("HRMS_NOTIFICATION_PROCESSOR_ENABLED", "HRMS_PAYROLL_PROVIDER_WORKER_ENABLED", "HRMS_PAYROLL_LIVE_RAILS_ENABLED"):
    assert os.environ.get(key) == "false"
assert os.environ.get("DJANGO_EMAIL_BACKEND") == "django.core.mail.backends.locmem.EmailBackend"
private = Path(os.environ["RUNNER_TEMP"]) / ("hrms-admission-" + uuid.uuid4().hex)
private.mkdir(mode=0o700)
os.environ["DJANGO_SECRET_KEY"] = secrets.token_urlsafe(48)
os.environ["HRMS_ADMISSION_PASSWORD"] = secrets.token_urlsafe(32)
os.environ["HRMS_MEDIA_ROOT"] = str(private / "media")
os.environ["HRMS_ADMISSION_MANIFEST"] = str(private / "workspace.json")
os.environ["PLAYWRIGHT_BROWSERS_PATH"] = os.environ.get("PLAYWRIGHT_BROWSERS_PATH", str(Path.home() / ".cache/ms-playwright"))
sys.path.insert(0, str(ROOT / "backend"))
import django  # noqa: E402

django.setup()
from django.core.management import call_command  # noqa: E402
from django.db import connection  # noqa: E402
from apps.attendance.models import AttendanceRecord, AttendanceRegularization  # noqa: E402
from apps.common.models import SaasCommercialAuditEvent  # noqa: E402
from apps.tenants.models import Tenant  # noqa: E402

with connection.cursor() as cursor:
    cursor.execute("select current_database(), current_user, current_schema(), inet_server_port()")
    assert cursor.fetchone() == ("hrms_ci_admission", "hrms_ci_admission", "public", 5432)
    cursor.execute("select count(*) from information_schema.tables where table_schema = 'public'")
    assert cursor.fetchone()[0] == 0
assert connection.vendor == "postgresql"
with (private / "migrate.log").open("x") as log, contextlib.redirect_stdout(log):
    call_command("migrate", interactive=False, verbosity=0)
with (private / "check.log").open("x") as log, contextlib.redirect_stdout(log):
    call_command("check")
seed = "ciadmit-" + uuid.uuid4().hex[:12]
manifest_path = Path(os.environ["HRMS_ADMISSION_MANIFEST"])
with (private / "provision.log").open("x") as log, contextlib.redirect_stdout(log):
    call_command("manage_playwright_workspace", seed_ref=seed, password=os.environ["HRMS_ADMISSION_PASSWORD"], output_file=str(manifest_path))
manifest_path.chmod(0o600)
manifest = json.loads(manifest_path.read_text())
assert manifest["tenant"]["code"] == f"pw-qa-{seed}"
record = AttendanceRegularization.objects.get(pk=manifest["fixtures"]["attendance_regularization_id"], tenant_id=manifest["tenant"]["id"]).attendance_record
manifest["admission_attendance_id"] = str(record.id)
manifest_path.write_text(json.dumps(manifest))
backend_log = (private / "backend.log").open("x")
backend = subprocess.Popen([sys.executable, "backend/manage.py", "runserver", "127.0.0.1:8999", "--noreload"], cwd=ROOT, stdout=backend_log, stderr=subprocess.STDOUT)
try:
    assert record.tenant_id == uuid.UUID(manifest["tenant"]["id"])
    assert record.employee_id == uuid.UUID(manifest["credentials"]["employee"]["employee_id"])
    admission_record = AttendanceRecord.objects.create(
        tenant=record.tenant, employee=record.employee, attendance_date=date(2028, 2, 9),
        status="absent", source="system", shift=record.shift, source_payload=record.source_payload,
    )
    for _ in range(120):
        assert backend.poll() is None
        with socket.socket() as sock:
            sock.settimeout(0.2)
            if sock.connect_ex(("127.0.0.1", 8999)) == 0:
                break
        time.sleep(0.25)
    else:
        raise RuntimeError("Isolated API did not start")
    report_path = private / "browser-report.json"
    browser_env = dict(os.environ, PLAYWRIGHT_JSON_OUTPUT_NAME=str(report_path))
    with (private / "browser.log").open("x") as log:
        result = subprocess.run(["pnpm", "--dir", "web", "exec", "playwright", "test", "tests/ci-admission/workforce-transaction.spec.ts", "--workers=1", "--retries=0", "--reporter=json", f"--output={private / 'results'}"], cwd=ROOT, env=browser_env, stdout=log, stderr=subprocess.STDOUT)
    if report_path.exists():
        report = json.loads(report_path.read_text())
        expected_titles = {
            "employee correction and manager approval",
            "HR login with delayed hydration",
            "HR login form, workspace and persisted attendance edit",
            "manager login form and workspace",
            "employee login form and workspace",
        }
        def summarize_suite(suite):
            for spec in suite.get("specs", []):
                if spec.get("title") in expected_titles:
                    for test in spec.get("tests", []):
                        print(f"BROWSER: {spec['title']}: {test.get('status', 'unknown')}", flush=True)
                        for attempt in test.get("results", []):
                            allowed_stages = {"login-open", "login-fill", "login-submit", "login-response-ok", "login-complete", "hr-workspace", "attendance-patch"}
                            for item in attempt.get("stdout", []):
                                for line in item.get("text", "").splitlines():
                                    if line.startswith("ADMISSION_STAGE ") and line.removeprefix("ADMISSION_STAGE ") in allowed_stages:
                                        print(line, flush=True)
                                    if line.startswith("ADMISSION_LOGIN_HTTP_STATUS ") and line.removeprefix("ADMISSION_LOGIN_HTTP_STATUS ").isdigit() and len(line.removeprefix("ADMISSION_LOGIN_HTTP_STATUS ")) == 3:
                                        print(line, flush=True)
                                    if line in {"HYDRATION_SUBMIT_DISABLED true", "HYDRATION_SUBMIT_DISABLED false", "HYDRATION_NATIVE_GET true", "HYDRATION_NATIVE_GET false", "HYDRATION_AUTHENTICATED_WORKSPACE true"}:
                                        print(line, flush=True)
                                    if line in {"WORKFORCE_STAGE employee-login-ok", "WORKFORCE_STAGE employee-workspace-ok", "WORKFORCE_STAGE correction-dialog-open", "WORKFORCE_STAGE correction-fields-entered", "WORKFORCE_STAGE correction-submitted", "WORKFORCE_STAGE manager-login-ok", "WORKFORCE_STAGE manager-workspace-ok", "WORKFORCE_STAGE correction-approved"}:
                                        print(line, flush=True)
                                    for prefix in ("WORKFORCE_SUBMIT_HTTP_STATUS ", "WORKFORCE_APPROVE_HTTP_STATUS "):
                                        if line.startswith(prefix) and len(line.removeprefix(prefix)) == 3 and line.removeprefix(prefix).isdigit():
                                            print(line, flush=True)
                            error = json.dumps([attempt.get("error", {}), attempt.get("errors", [])])
                            for marker, category in (("Timeout", "timeout"), ("ECONNREFUSED", "connection refused"), ("Executable doesn't exist", "Chromium executable missing"), ("TypeError", "type error"), ("Expected:", "assertion mismatch"), ("expect(", "assertion mismatch")):
                                if marker in error:
                                    print(f"BROWSER FAILURE CATEGORY: {category}", flush=True)
                                    break
            for child in suite.get("suites", []):
                summarize_suite(child)
        for suite in report.get("suites", []):
            summarize_suite(suite)
        if report.get("errors"):
            print("BROWSER: runner reported a startup or global error; private diagnostics unavailable after runner teardown", flush=True)
    else:
        print("BROWSER: no structured report was produced", flush=True)
    if result.returncode:
        raise RuntimeError("Browser admission failed; private output is not published")
    correction = AttendanceRegularization.objects.get(tenant_id=record.tenant_id, attendance_record_id=admission_record.id, reason="CI admission synthetic correction")
    admission_record.refresh_from_db()
    assert correction.status == "approved" and correction.manager_comment == "CI admission synthetic approval"
    assert correction.employee_id == admission_record.employee_id and admission_record.is_regularized
    assert correction.requested_check_in_at == admission_record.check_in_at == datetime(2028, 2, 9, 3, 30, tzinfo=timezone.utc)
    assert correction.requested_check_out_at == admission_record.check_out_at == datetime(2028, 2, 9, 11, 30, tzinfo=timezone.utc)
    assert SaasCommercialAuditEvent.objects.filter(tenant_id=record.tenant_id, event_type="attendance_regularization_approved", actor_identifier=manifest["credentials"]["manager"]["username"], event_snapshot__attendance_regularization_id=str(correction.id)).exists()
    print("PASS: PostgreSQL correction approved, attendance UTC instants and manager audit verified")
finally:
    backend.terminate()
    try:
        backend.wait(timeout=10)
    except subprocess.TimeoutExpired:
        backend.kill()
        backend.wait()
    backend_log.close()
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        call_command("manage_playwright_workspace", seed_ref=seed, cleanup=True, dry_run=True)
    plan = json.loads(output.getvalue())
    assert plan["action"] == "cleanup_dry_run"
    assert plan["tenant"]["id"] == manifest["tenant"]["id"]
    assert plan["tenant"]["code"] == manifest["tenant"]["code"]
    assert plan["ownership"]["seed_ref"] == seed
    assert not plan["private_file_cleanup"]["targets"]
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        call_command("manage_playwright_workspace", seed_ref=seed, cleanup=True)
    outcome = json.loads(output.getvalue())
    assert outcome["tenant"]["id"] == manifest["tenant"]["id"] and outcome["verified_absent"]
    assert not Tenant.objects.filter(pk=manifest["tenant"]["id"]).exists()
    print("PASS: ownership-verified exact-tenant cleanup, zero private file targets")
