#!/bin/sh
# Arma en la raíz del repositorio los archivos que sirve caja.miramelindo.com.
# La URL y la clave publicable de Supabase son públicas por diseño (van dentro de la página).
cd "$(dirname "$0")" && python3 build.py https://ejhdsyfwdqlrmkwqpicz.supabase.co sb_publishable_rWzxLI9AIXzZ4vgHIKWc1A_ZWoXzj_p ..
