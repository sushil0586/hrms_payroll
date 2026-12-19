"""Strict PostgreSQL identity for the dedicated integrated CI service."""
import os


def expected_database_identity(campaign_identity):
    """Keep each campaign's frozen identity unless dedicated CI is selected."""
    if os.environ.get("HRMS_CI_DATABASE_IDENTITY") != "1":
        return campaign_identity
    assert os.environ.get("CI") == "true"
    assert os.environ.get("DJANGO_SETTINGS_MODULE") == "config.settings.base"
    assert os.environ.get("POSTGRES_HOST") == "127.0.0.1"
    assert os.environ.get("POSTGRES_DB") == "hrms_ci"
    assert os.environ.get("POSTGRES_USER") == "hrms_ci"
    return ("test_hrms_ci", "hrms_ci", "public", 5432)
