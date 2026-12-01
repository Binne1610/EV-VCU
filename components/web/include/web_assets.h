#pragma once

#include <stddef.h>

/**
 * @brief Mot asset tinh duoc nhung vao firmware.
 *
 * Duoc sinh tu dong boi tools/embed_assets.py tu thu muc www/.
 * KHONG SUA tay -- moi thay doi se bi ghi de khi build lai.
 */
typedef struct
{
    const char *uri;     /* Duong dan HTTP, vi du: "/index.html"         */
    const char *mime;    /* MIME type, vi du: "text/html; charset=utf-8" */
    const char *content; /* Noi dung nhi phan cua file                   */
    size_t      length;  /* Kich thuoc content tinh bang byte             */
} web_asset_t;

extern const web_asset_t web_assets[];
extern const size_t      web_asset_count;
