"""Write a committed JSON file atomically.

Shared by fetch_references.py, discover_references.py and extract_concept_graph.py,
so every tracked JSON file gets the same durability and output guarantees.
"""

import json
import os
from pathlib import Path
import tempfile


def atomic_write_json(path, data, *, sort_keys=True):
    """Serialize first, then replace `path` from the same directory after a full,
    fsynced write. Keeps the existing file's permissions and rejects NaN."""
    contents = json.dumps(data, indent=2, ensure_ascii=False, sort_keys=sort_keys,
                          allow_nan=False) + '\n'
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', newline='\n', dir=path.parent,
                                         prefix=f'.{path.name}.', suffix='.tmp',
                                         delete=False) as stream:
            temporary = Path(stream.name)
            stream.write(contents)
            stream.flush()
            os.fsync(stream.fileno())
        if path.exists():
            temporary.chmod(path.stat().st_mode & 0o777)
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)
