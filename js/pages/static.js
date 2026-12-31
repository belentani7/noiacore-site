/**
 * Páginas de contenido: solo necesitan idioma, cabecera y pie. Se separan del
 * resto para que ninguna de ellas cargue el motor ni el audio.
 */

import { boot } from './boot.js';

const path = window.location.pathname.replace(/\/$/, '') || '/';
const active = ['/about', '/privacy', '/legal', '/research', '/engineering'].includes(path) ? path : '/';

boot({ active });
