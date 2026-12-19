"""Base Django settings for the HRMS backend."""

import os
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[2]

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "security_audit_json": {
            "()": "apps.common.security_logging.SecurityAuditJsonFormatter",
        },
    },
    "handlers": {
        "staging_evidence_audit": {
            "class": "logging.StreamHandler",
            "formatter": "security_audit_json",
            "level": "INFO",
            "stream": "ext://sys.stdout",
        },
    },
    "loggers": {
        "hrms.security.staging_evidence": {
            "handlers": ["staging_evidence_audit"],
            "level": "INFO",
            "propagate": False,
        },
    },
}


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_int(name: str, default: int) -> int:
    value = os.getenv(name)
    if value is None or not value.strip():
        return default
    try:
        return int(value)
    except ValueError:
        return default


def env_list(name: str) -> list[str]:
    return [item.strip() for item in os.getenv(name, "").split(",") if item.strip()]


SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "change-me-in-real-environments")
DEBUG = False
HRMS_ENVIRONMENT = os.getenv("HRMS_ENVIRONMENT", "local")
HRMS_STAGING_ENVIRONMENT_FINGERPRINT = os.getenv("HRMS_STAGING_ENVIRONMENT_FINGERPRINT", "")
HRMS_STAGING_EVIDENCE_DB_ROLE = os.getenv("HRMS_STAGING_EVIDENCE_DB_ROLE", "")
HRMS_STAGING_EVIDENCE_API_ENABLED = env_bool("HRMS_STAGING_EVIDENCE_API_ENABLED", False)
HRMS_STAGING_EVIDENCE_API_ACTORS = env_list("HRMS_STAGING_EVIDENCE_API_ACTORS")
HRMS_STAGING_SYNTHETIC_EMAIL_DOMAINS = env_list("HRMS_STAGING_SYNTHETIC_EMAIL_DOMAINS")
HRMS_STAGING_SYNTHETIC_CLEANUP_ENABLED = env_bool("HRMS_STAGING_SYNTHETIC_CLEANUP_ENABLED", False)
HRMS_STAGING_EMAIL_ALLOWED_RECIPIENTS = env_list("HRMS_STAGING_EMAIL_ALLOWED_RECIPIENTS")
HRMS_STAGING_EMAIL_ALLOW_REGISTERED_USERS = env_bool("HRMS_STAGING_EMAIL_ALLOW_REGISTERED_USERS", False)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS")
USE_X_FORWARDED_HOST = env_bool("DJANGO_USE_X_FORWARDED_HOST", True)
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
HRMS_PUBLIC_APP_URL = os.getenv("HRMS_PUBLIC_APP_URL", "http://localhost:3000").rstrip("/")
PASSWORD_RESET_TIMEOUT = env_int("DJANGO_PASSWORD_RESET_TIMEOUT", 60 * 60 * 24 * 2)

DJANGO_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
]

THIRD_PARTY_APPS = [
    "rest_framework",
    "rest_framework.authtoken",
    "drf_spectacular",
]

LOCAL_APPS = [
    "apps.common.apps.CommonConfig",
    "apps.tenants.apps.TenantsConfig",
    "apps.tenant_onboarding.apps.TenantOnboardingConfig",
    "apps.iam.apps.IamConfig",
    "apps.platform_policies.apps.PlatformPoliciesConfig",
    "apps.platform_config.apps.PlatformConfigConfig",
    "apps.organizations.apps.OrganizationsConfig",
    "apps.employees.apps.EmployeesConfig",
    "apps.employee_lifecycle.apps.EmployeeLifecycleConfig",
    "apps.documents.apps.DocumentsConfig",
    "apps.leave_management.apps.LeaveManagementConfig",
    "apps.attendance.apps.AttendanceConfig",
    "apps.payroll.apps.PayrollConfig",
    "apps.workflows.apps.WorkflowsConfig",
    "apps.notifications.apps.NotificationsConfig",
    "apps.reports.apps.ReportsConfig",
    "apps.audit.apps.AuditConfig",
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

DATABASES = {
    "default": {
        "ENGINE": os.getenv("DJANGO_DB_ENGINE", "django.db.backends.postgresql"),
        "NAME": os.getenv("POSTGRES_DB", "hrms"),
        "USER": os.getenv("POSTGRES_USER", "postgres"),
        "PASSWORD": os.getenv("POSTGRES_PASSWORD", "postgres"),
        "HOST": os.getenv("POSTGRES_HOST", "localhost"),
        "PORT": os.getenv("POSTGRES_PORT", "5432"),
        "CONN_MAX_AGE": env_int("DJANGO_DB_CONN_MAX_AGE", 0),
        "CONN_HEALTH_CHECKS": env_bool("DJANGO_DB_CONN_HEALTH_CHECKS", False),
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = Path(os.getenv("HRMS_MEDIA_ROOT", str(BASE_DIR / "media")))

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "iam.User"

REST_FRAMEWORK = {
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
        "rest_framework.authentication.SessionAuthentication",
        "rest_framework.authentication.BasicAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
}

SPECTACULAR_SETTINGS = {
    "TITLE": "HRMS Backend API",
    "DESCRIPTION": "API surface for the HRMS-first SaaS platform.",
    "VERSION": "0.1.0",
}

CELERY_BROKER_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
CELERY_RESULT_BACKEND = CELERY_BROKER_URL
CELERY_TASK_DEFAULT_QUEUE = os.getenv("CELERY_TASK_DEFAULT_QUEUE", "celery")
CELERY_REDIS_GLOBAL_KEYPREFIX = os.getenv("CELERY_REDIS_GLOBAL_KEYPREFIX", "")
CELERY_BROKER_TRANSPORT_OPTIONS = (
    {"global_keyprefix": CELERY_REDIS_GLOBAL_KEYPREFIX}
    if CELERY_REDIS_GLOBAL_KEYPREFIX
    else {}
)
CELERY_RESULT_BACKEND_TRANSPORT_OPTIONS = (
    {"global_keyprefix": CELERY_REDIS_GLOBAL_KEYPREFIX}
    if CELERY_REDIS_GLOBAL_KEYPREFIX
    else {}
)
CELERY_WORKER_ENABLE_REMOTE_CONTROL = env_bool("CELERY_WORKER_ENABLE_REMOTE_CONTROL", True)
CELERY_WORKER_SEND_TASK_EVENTS = env_bool("CELERY_WORKER_SEND_TASK_EVENTS", False)
CELERY_TASK_SEND_SENT_EVENT = env_bool("CELERY_TASK_SEND_SENT_EVENT", False)
DATA_ERASURE_EXECUTION_ENABLED = env_bool("DATA_ERASURE_EXECUTION_ENABLED", False)
LEAVE_YEAR_CLOSE_STALE_SECONDS = env_int("LEAVE_YEAR_CLOSE_STALE_SECONDS", 1800)
CELERY_BEAT_SCHEDULE = {
    "process-due-leave-auto-approvals": {
        "task": "leave.process_due_auto_approvals",
        "schedule": 60.0,
        "kwargs": {"limit": 100},
    },
    "dispatch-pending-payroll-background-jobs": {
        "task": "payroll.dispatch_pending_background_jobs",
        "schedule": 2.0,
        "kwargs": {"limit": 100},
    },
    "dispatch-pending-leave-year-close-runs": {
        "task": "leave.dispatch_pending_year_close_runs",
        "schedule": 15.0,
        "kwargs": {"limit": 50},
    },
}

# Email delivery is routed through Django's mail backend. Local and test
# environments can keep console/locmem backends, while staging/production can
# switch to Amazon SES SMTP with deployment-managed secrets.
EMAIL_BACKEND = os.getenv("DJANGO_EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
EMAIL_TRANSPORT_BACKEND = os.getenv("DJANGO_EMAIL_TRANSPORT_BACKEND", EMAIL_BACKEND)
EMAIL_HOST = os.getenv("DJANGO_EMAIL_HOST", "")
EMAIL_PORT = env_int("DJANGO_EMAIL_PORT", 587)
EMAIL_HOST_USER = os.getenv("DJANGO_EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.getenv("DJANGO_EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("DJANGO_EMAIL_USE_TLS", True)
EMAIL_USE_SSL = env_bool("DJANGO_EMAIL_USE_SSL", False)
EMAIL_TIMEOUT = env_int("DJANGO_EMAIL_TIMEOUT", 20)
DEFAULT_FROM_EMAIL = os.getenv("DJANGO_DEFAULT_FROM_EMAIL", "hrms@example.local")
SERVER_EMAIL = os.getenv("DJANGO_SERVER_EMAIL", DEFAULT_FROM_EMAIL)

NOTIFICATION_PROCESSOR_ENABLED = env_bool("HRMS_NOTIFICATION_PROCESSOR_ENABLED", False)
NOTIFICATION_PROCESSOR_INTERVAL_SECONDS = env_int("HRMS_NOTIFICATION_PROCESSOR_INTERVAL_SECONDS", 60)
NOTIFICATION_PROCESSOR_LIMIT = env_int("HRMS_NOTIFICATION_PROCESSOR_LIMIT", 100)

if NOTIFICATION_PROCESSOR_ENABLED:
    CELERY_BEAT_SCHEDULE["process-pending-notifications"] = {
        "task": "notifications.process_pending",
        "schedule": max(10, NOTIFICATION_PROCESSOR_INTERVAL_SECONDS),
        "kwargs": {"limit": NOTIFICATION_PROCESSOR_LIMIT},
    }

# Payroll artifact storage keeps secrets outside artifact snapshots. Production
# deployments can populate these from a secret manager or inject SDK clients.
PAYROLL_ARTIFACT_STORAGE_CREDENTIALS: dict = {}
PAYROLL_ARTIFACT_STORAGE_CLIENT_FACTORIES: dict = {}
PAYROLL_ARTIFACT_STORAGE_POLICIES: dict = {}
PAYROLL_ARTIFACT_STORAGE_CONTROL_VERIFIERS: dict = {}
PAYROLL_ARTIFACT_STORAGE_CONTROL_VERIFICATION_MODE = os.getenv(
    "PAYROLL_ARTIFACT_STORAGE_CONTROL_VERIFICATION_MODE",
    "declaration",
)

# Payroll provider adapters follow the same rule: snapshots may store refs and
# descriptors, while secret material lives in environment-managed settings.
PAYROLL_PROVIDER_CREDENTIALS: dict = {}
PAYROLL_PROVIDER_ADAPTERS: dict = {}
PAYROLL_PROVIDER_HTTP_TRANSPORTS: dict = {}
PAYROLL_PROVIDER_PACKAGES: dict = {}
PAYROLL_BANK_PAYOUT_CLIENTS: dict = {}
PAYROLL_ACCOUNTING_JOURNAL_CLIENTS: dict = {}
PAYROLL_STATUTORY_FILING_CLIENTS: dict = {}
HRMS_PAYROLL_PROVIDER_WORKER_ENABLED = env_bool("HRMS_PAYROLL_PROVIDER_WORKER_ENABLED", False)
