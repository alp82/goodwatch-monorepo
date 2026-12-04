# extra_requirements:
# wmill
"""Scoped collector endpoint; serialized to avoid overwriting overlapping samples."""
from datetime import datetime, timezone
from f.monitoring.site_samples import merge, resource_api, validate


def main(sample: dict):
    now = datetime.now(timezone.utc)
    validate(sample, now)
    request = resource_api()
    path = 'f/monitoring/site_' + sample['instance'].replace('-', '_') + '_state'
    old = request('GET', 'resources/get/' + path)
    value = merge(old['value'] if old else None, sample, now)
    if old:
        request('POST', 'resources/update_value/' + path, json={'value': value})
    else:
        request('POST', 'resources/create', json={'path': path, 'value': value, 'resource_type': 'state'})
    return {'instance': sample['instance'], 'observed_at': sample['observed_at'], 'accepted': True}
