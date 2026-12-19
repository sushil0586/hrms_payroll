"""The integrated CI identity must not relax frozen campaign checks."""
import pytest

from ci_database_identity import expected_database_identity


def test_campaign_identity_is_preserved_outside_ci(monkeypatch):
    monkeypatch.delenv("HRMS_CI_DATABASE_IDENTITY", raising=False)
    identity = ("test_campaign", "campaign_user", "public", 55491)
    assert expected_database_identity(identity) == identity


@pytest.mark.parametrize("key,value", [
    ("CI", "false"),
    ("DJANGO_SETTINGS_MODULE", "config.settings.local"),
    ("POSTGRES_HOST", "production.invalid"),
    ("POSTGRES_DB", "other"),
    ("POSTGRES_USER", "other"),
])
def test_ci_identity_rejects_non_ci_configuration(monkeypatch, key, value):
    for name, valid in {"HRMS_CI_DATABASE_IDENTITY": "1", "CI": "true",
                        "DJANGO_SETTINGS_MODULE": "config.settings.base",
                        "POSTGRES_HOST": "127.0.0.1", "POSTGRES_DB": "hrms_ci",
                        "POSTGRES_USER": "hrms_ci"}.items():
        monkeypatch.setenv(name, valid)
    monkeypatch.setenv(key, value)
    with pytest.raises(AssertionError):
        expected_database_identity(("test_campaign", "campaign_user", "public", 55491))
