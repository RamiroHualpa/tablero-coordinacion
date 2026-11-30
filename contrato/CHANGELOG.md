# Registro de cambios del contrato `seguimiento.snapshot`

Cada versión publicada del esquema figura acá con su fecha, el tipo de cambio y el efecto sobre quien emite (la skill) y quien recibe (la base y el tablero). La versión exacta del esquema está en su propiedad `x-version-esquema`, y su huella SHA-256 en `schema/huellas.json`: una prueba falla si el contenido de un esquema cambia sin que cambie la versión.

Reglas de versionado (ver `README.md`):

- **PARCHE**: solo documentación o mensajes del esquema.
- **MENOR**: agrega propiedades opcionales. Un receptor que conoce hasta la menor N rechaza una menor superior.
- **MAYOR**: cualquier otro cambio (propiedades obligatorias nuevas, nuevos valores de enumeraciones, restricciones más estrictas, cambios de significado). La mayor anterior sigue aceptándose, al menos, un periodo académico completo.

Para publicar una versión nueva: subir `x-version-esquema`, agregar su entrada acá y registrar su huella con

```
python -c "from contrato_tablero.esquema import huella; from pathlib import Path; print(huella(Path('contrato/schema/ARCHIVO.json').read_bytes()))"
```

## 1.0.0 — 2026-11-29

- **Tipo**: versión inicial (MAYOR 1).
- **Emisores**: deben declarar `contrato` = `seguimiento.snapshot`, `version` = `1.x.y`, el bloque `generado` con el hash canónico y la matriz alumno × actividad completa.
- **Receptores**: aceptan `1.0.x`; rechazan con `VERSION_NO_SOPORTADA` cualquier otra mayor o una menor superior a la que conocen.
- **Retiro de la mayor anterior**: no aplica (primera versión).
