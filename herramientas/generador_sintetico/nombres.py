"""Listas de nombres y apellidos INVENTADOS (no corresponden a personas reales).

Las combinaciones pueden parecerse a nombres existentes por casualidad; por eso todo snapshot
generado lleva la marca `generador-sintetico` en `generado.herramienta` y los dominios son
`example.edu`. Todas las cadenas están en forma NFC.
"""

from __future__ import annotations

NOMBRES: tuple[str, ...] = tuple(
    (  # noqa: SIM905
        "Aldeva Brenzo Calixa Domerio Elbira Fandor Gelsia Hurbano Ilvana Jaquelo "
        "Kendra Lorvín Marzelí Nubiel Orlanda Pimenta Quenia Rovidio Sabrenia Tirsé "
        "Ulmara Vendelio Wilmara Xandro Yolvén Zarela Ánsel Belmira Cándor Dalmira "
        "Éfora Fulvio Gaspia Helvecia Íbero Jarilda Lunel Mirtán Ñandor Ónix"
    ).split()
)

APELLIDOS: tuple[str, ...] = tuple(
    (  # noqa: SIM905
        "Abelmar Barquedo Calderán Dumbrino Escolvar Fontevar Galdrez Hualtín "
        "Irigoyo Jacobelo Kalmeda Lasparro Marquelio Nobrales Orcastro Peñalvar "
        "Quiñelo Rondaval Salvedra Tolmedo Urdangas Valdesar Wenzelio Yumbrán "
        "Zabaleta-Ejemplo Aguirrel Bocalán Cardenoso Dorimar Echenave Farigüel Gorrimar "
        "Hermoseda Ibarvel Junquera-Muestra Lagomar Mondragal Nevarrón Ocampel Pardobal "
        "Quintaval Rubiñal Sandoval-Prueba Taborel Ugarmín Velasquel Yarabil Zumarrán "
        "Almonacid-Ficticio Berrocal-Ejemplo Castañel Duarvel Elizondo-Muestra Fagundel "
        "Garmendal Heredalo Iturraval Jiménel Larrañal Muñarte"
    ).split()
)
