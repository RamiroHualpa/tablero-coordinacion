# Despliegue en Pages

## ADDED Requirements

### Requirement: Publicación solo del demo
Cuando las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` estén las dos vacías, el workflow `Pages` SHALL publicar solo el demo en `/tablero-coordinacion/demo/` y, en la raíz, una portada sin scripts que lleve al demo; si falta solo una de las dos SHALL fallar como antes.

#### Scenario: Repositorio sin Supabase
- **WHEN** corre `Pages` con `PAGES_HABILITADO = true` y sin variables de Supabase
- **THEN** el sitio responde en la raíz con la portada y en `/demo/` con el demo, y la guardia del artefacto pasa

#### Scenario: Variables incompletas
- **WHEN** está `VITE_SUPABASE_URL` pero no `VITE_SUPABASE_ANON_KEY`
- **THEN** el workflow falla indicando la variable que falta
