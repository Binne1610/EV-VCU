import os
import sys
import mimetypes

HEADER = """#include "web_assets.h"

"""

HFILE = """#pragma once

#include <stddef.h>

typedef struct
{
    const char *uri;
    const char *mime;
    const char *content;
    size_t length;
} web_asset_t;

extern const web_asset_t web_assets[];
extern const size_t web_asset_count;

"""

def raw(name, text):
    return f'const char {name}[] = R"ASSET({text})ASSET";\n\n'

def symbol(path):
    return "asset_" + path.replace("/", "_").replace(".", "_").replace("-", "_")

def bundle_assets(www):
    js_files = [
        "auth.js", "ringBuffer.js", "objectPath.js", "canRegistry.js",
        "canDatabase.js", "canDispatcher.js", "chartChannel.js",
        "seriesBuilder.js", "optionBuilder.js", "datastore.js",
        "motorState.js", "dispatcher.js", "websocket.js", "api.js",
        "router.js", "protocol.js", "dashboard.js", "bms.js", "realtimeChart.js",
        "canMonitor.js", "gauge.js", "logBuffer.js", "logger.js",
        "csvExporter.js", "loggerToolbar.js", "pid.js", "settings.js",
        "ui.js", "app.js", "diagnostics.js"
    ]
    css_files = [
        "style.css", "sidebar.css", "dashboard.css", "chart.css",
        "gauge.css", "can.css", "diagnostics.css", "bms.css", "login.css"
    ]

    bundle_js_path = os.path.join(www, "js", "app.bundle.js")
    js_content = []
    for f in js_files:
        path = os.path.join(www, "js", f)
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as fp:
                js_content.append(f"/* --- {f} --- */\n" + fp.read() + "\n")
    with open(bundle_js_path, "w", encoding="utf-8") as fp:
        fp.write("\n".join(js_content))

    bundle_css_path = os.path.join(www, "css", "app.bundle.css")
    css_content = []
    for f in css_files:
        path = os.path.join(www, "css", f)
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as fp:
                css_content.append(f"/* --- {f} --- */\n" + fp.read() + "\n")
    with open(bundle_css_path, "w", encoding="utf-8") as fp:
        fp.write("\n".join(css_content))

def main():

    if len(sys.argv) < 3:
        print("Usage: embed_assets.py <www> <out_cpp>")
        return

    www = sys.argv[1]
    out_cpp = sys.argv[2]

    bundle_assets(www)

    out_h = out_cpp.replace(".cpp", ".h")

    cpp = HEADER
    hpp = HFILE

    assets = []

    for root, dirs, files in os.walk(www):

        dirs.sort()
        files.sort()

        for f in files:

            full = os.path.join(root, f)

            rel = os.path.relpath(full, www).replace("\\", "/")

            uri = "/" + rel

            if rel == "index.html":
                uri = "/"

            mime = mimetypes.guess_type(rel)[0]

            if mime is None:
                mime = "text/plain"

            sym = symbol(rel)

            with open(full, "r", encoding="utf-8") as fp:
                data = fp.read()

            data_bytes = data.encode('utf-8')
            length = len(data_bytes)

            cpp += raw(sym, data)

            hpp += f"extern const char {sym}[];\n"

            assets.append((uri, mime, sym, length))

    cpp += "\nconst web_asset_t web_assets[]={\n"

    for uri, mime, sym, length in assets:
        cpp += f'    {{"{uri}","{mime}",{sym},{length}}},\n'

    cpp += "};\n\n"

    cpp += f"const size_t web_asset_count={len(assets)};\n"

    with open(out_cpp, "w", encoding="utf-8") as fp:
        fp.write(cpp)

    with open(out_h, "w", encoding="utf-8") as fp:
        fp.write(hpp)

    print("Embedded", len(assets), "files")

if __name__ == "__main__":
    main()