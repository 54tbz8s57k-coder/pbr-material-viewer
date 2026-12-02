"""Prepare the static viewer data from a local Measured Materials library."""

import argparse
import json
from html.parser import HTMLParser
from pathlib import Path
import re
from shutil import copyfile
from urllib.parse import urlsplit


DEFAULT_SOURCE = Path("../Materials/web/download/measured-materials")  # unzipped measured-materials download
OUTPUT = Path(__file__).resolve().parent / "data"
TABLE_ROW = re.compile(
    r"^\|\s*([a-z0-9_]+)\s*\|\s*([a-z_]+)\s*\|[^|]+\|\s*(yes|no)\s*\|\s*$",
    re.MULTILINE,
)


class CitationParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text = []
        self.urls = []

    def handle_data(self, data):
        self.text.append(data)

    def handle_starttag(self, tag, attrs):
        if tag == "br":
            self.text.append(" ")
        if tag == "a":
            url = dict(attrs).get("href") or ""
            parsed = urlsplit(url)
            if parsed.scheme in {"https", "http"} and parsed.netloc and url not in self.urls:
                self.urls.append(url)


def citation(value):
    parser = CitationParser()
    # Some source records end midway through an HTML tag.
    parser.feed(re.sub(r"<[^<>]*$", "", value))
    parser.close()
    return {"text": " ".join("".join(parser.text).split()), "urls": parser.urls}


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def build(source):
    rows = TABLE_ROW.findall((source / "README.md").read_text(encoding="utf-8"))
    table = {material_id: (category, status) for material_id, category, status in rows}
    materials_dir = source / "materials"
    records = {path.parent.name for path in materials_dir.glob("*/material.json")}
    if len(rows) != 49 or len(table) != 49 or records != table.keys():
        raise ValueError("Expected 49 unique verification rows matching the material records")

    manifest = []
    exports = []
    for material_id, (category, status) in table.items():
        folder = materials_dir / material_id
        record = load_json(folder / "material.json")
        if record["category"] != category:
            raise ValueError(f"README category differs from the record for {material_id}")
        gltf_path = folder / f"{material_id}.gltf"
        gltf = load_json(gltf_path)
        for resource in gltf.get("buffers", []) + gltf.get("images", []):
            if "uri" in resource and not resource["uri"].startswith("data:"):
                raise ValueError(f"{gltf_path.name} requires a separate asset")
        export = gltf["materials"][0]
        volume = export.get("extensions", {}).get("KHR_materials_volume")
        params = record["openpbr"]
        manifest.append({
            "id": material_id,
            "name": record["name"],
            "category": category,
            "parameters": {
                "base_color": params["base_color"],
                "ior": params["specular_ior"],
                "roughness": params["specular_roughness"],
                "metalness": params["base_metalness"],
                "transmission": params.get("transmission_weight", 0),
            },
            "volume": volume,
            "sources": [citation(value) for value in record["provenance"]["sources"]],
            "limitations": record["limitations"],
            "gltf_limitations": export.get("extras", {}).get("limitations", []),
            "all_checks_pass": status == "yes",
        })
        exports.append(gltf_path)

    encoded = json.dumps(manifest, ensure_ascii=False, allow_nan=False, indent=2)
    OUTPUT.mkdir(exist_ok=True)
    for path in exports:
        copyfile(path, OUTPUT / path.name)
    (OUTPUT / "manifest.json").write_text(encoded + "\n", encoding="utf-8")
    print(f"Copied {len(exports)} glTF files to data/")
    print(f"Wrote {len(manifest)} entries to data/manifest.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help="Local library directory")
    build(parser.parse_args().source)
