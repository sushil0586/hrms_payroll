import json
import os
import subprocess
import sys
from pathlib import Path


BACKEND_ROOT = Path(__file__).resolve().parents[1]
SETTING_NAMES = (
    "CELERY_TASK_DEFAULT_QUEUE",
    "CELERY_REDIS_GLOBAL_KEYPREFIX",
    "CELERY_WORKER_ENABLE_REMOTE_CONTROL",
    "CELERY_WORKER_SEND_TASK_EVENTS",
    "CELERY_TASK_SEND_SENT_EVENT",
)


def read_celery_configuration(overrides: dict[str, str] | None = None) -> dict:
    env = os.environ.copy()
    for name in SETTING_NAMES:
        env.pop(name, None)
    env.update(overrides or {})

    probe = """
import json

from config.celery import app
from config.settings import base

print(json.dumps({
    "django": {
        "queue": base.CELERY_TASK_DEFAULT_QUEUE,
        "broker_options": base.CELERY_BROKER_TRANSPORT_OPTIONS,
        "result_options": base.CELERY_RESULT_BACKEND_TRANSPORT_OPTIONS,
        "remote_control": base.CELERY_WORKER_ENABLE_REMOTE_CONTROL,
        "worker_events": base.CELERY_WORKER_SEND_TASK_EVENTS,
        "task_events": base.CELERY_TASK_SEND_SENT_EVENT,
    },
    "celery": {
        "queue": app.conf.task_default_queue,
        "broker_options": app.conf.broker_transport_options,
        "result_options": app.conf.result_backend_transport_options,
        "remote_control": app.conf.worker_enable_remote_control,
        "worker_events": app.conf.worker_send_task_events,
        "task_events": app.conf.task_send_sent_event,
    },
}, sort_keys=True))
"""
    result = subprocess.run(
        [sys.executable, "-c", probe],
        cwd=BACKEND_ROOT,
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(result.stdout)


def test_celery_redis_namespace_defaults_are_backward_compatible():
    configuration = read_celery_configuration()
    expected = {
        "queue": "celery",
        "broker_options": {},
        "result_options": {},
        "remote_control": True,
        "worker_events": False,
        "task_events": False,
    }

    assert configuration["django"] == expected
    assert configuration["celery"] == expected


def test_celery_redis_namespace_is_environment_driven():
    configuration = read_celery_configuration(
        {
            "CELERY_TASK_DEFAULT_QUEUE": "hrms",
            "CELERY_REDIS_GLOBAL_KEYPREFIX": "hrms:",
            "CELERY_WORKER_ENABLE_REMOTE_CONTROL": "false",
            "CELERY_WORKER_SEND_TASK_EVENTS": "false",
            "CELERY_TASK_SEND_SENT_EVENT": "false",
        }
    )
    expected = {
        "queue": "hrms",
        "broker_options": {"global_keyprefix": "hrms:"},
        "result_options": {"global_keyprefix": "hrms:"},
        "remote_control": False,
        "worker_events": False,
        "task_events": False,
    }

    assert configuration["django"] == expected
    assert configuration["celery"] == expected
