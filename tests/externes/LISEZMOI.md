# Schémas externes

- `openapi-3.1.schema.json` : schéma officiel de la spécification OpenAPI 3.1 (OpenAPI Initiative,
  licence Apache 2.0), version `2021-04-15`, repris du paquet npm `@apidevtools/openapi-schemas` 2.1.0
  (`schemas/v3.1/schema.json`). Une seule retouche, celle de la version `2022-10-07` du schéma
  officiel : `$ref` d'une référence est une `uri-reference` (et non une `uri`), sans quoi
  `#/components/…` serait refusé. Sert à `tests/execution-ecarts.test.js` (forme de `GET /api/openapi.json`).
