# noiacore.com · artefacto publicado

Este repositorio contiene **solo el artefacto** de NOIACORE.COM · LAB: lo mismo
que el navegador recibe al abrir el sitio. No contiene el servidor, ni las
pruebas, ni el catálogo fuente.

- Fuente de verdad: repositorio privado `belentani7/noiacore-lab`.
- Generado con `python3 _tools/export.py`. No editar a mano: el siguiente export
  sobrescribe el contenido.
- Rutas limpias servidas como ficheros reales (`/lab` → `lab.html`).
- La API es estática: `api/manifest`, `api/divisions`, `api/modules`,
  `api/archive`, `api/research`, `api/health`.

## Lo que este despliegue no tiene

Un host estático no ejecuta código de servidor. Por tanto **aquí no hay límite
de tasa por IP ni validación en servidor**: eso vive en `noiacore/server.py` y
solo existe donde se ejecute el servidor propio. La CSP se aplica mediante
`<meta http-equiv>` porque GitHub Pages no permite cabeceras de respuesta.

Ningún dato de este sitio está inventado: el archivo musical solo lista fuentes
reales, el tempo se declara aproximado y LUFS se declara ausente.
