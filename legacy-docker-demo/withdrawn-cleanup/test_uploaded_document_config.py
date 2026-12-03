"""Uploaded-document worker configuration stays independent of root dotenv values."""

import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import numpy as np

from scripts.ingest_uploaded_document import ingest_single_document


class UploadedDocumentConfigurationTests(unittest.TestCase):
    def test_worker_database_and_uri_propagation_survives_root_dotenv(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            md_file = Path(tmpdir) / "TEST_DOC.md"
            md_file.write_text("# Policy\nItems may be returned within 30 days.\n", encoding="utf-8")

            captured_init = {}

            class CapturingIngestor:
                def __init__(self, **kwargs):
                    captured_init.update(kwargs)
                    self.collection = Mock()
                    self.collection.count_documents.return_value = 0
                    self.model = Mock()
                    self.model.encode.return_value = np.zeros((1, 384), dtype=np.float32)
                    self.client = Mock()

                def _parse_file(self, path):
                    return [{"doc_id": path.stem, "section": "Policy", "text": "Items may be returned within 30 days."}]

            with patch.dict(
                os.environ,
                {
                    "MONGODB_URI": "mongodb://fixture_user:fixture_pass@mongodb:27017/?directConnection=true",
                    "MONGODB_DB_NAME": "fixture_database",
                    "MONGODB_COLLECTION_NAME": "doc_vectors",
                },
                clear=False,
            ), patch("scripts.ingest_uploaded_document.DocumentIngestor", CapturingIngestor):
                result = ingest_single_document(
                    file_path=md_file,
                    tenant_id="fixture_business",
                    overwrite=True,
                    doc_id_override="TEST_DOC",
                    db_name_override="fixture_database",
                )

            self.assertEqual(result["status"], "success")
            self.assertEqual(captured_init["db_name"], "fixture_database")
            self.assertEqual(
                captured_init["mongo_uri"],
                "mongodb://fixture_user:fixture_pass@mongodb:27017/?directConnection=true",
            )


if __name__ == "__main__":
    unittest.main()
