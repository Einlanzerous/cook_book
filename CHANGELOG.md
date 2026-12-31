# Changelog

## [2.8.0](https://github.com/Einlanzerous/cook_book/compare/v2.7.0...v2.8.0) (2026-12-31)


### Features

* full-text search over recipes, ingredients and cooks (COOK-16) ([#43](https://github.com/Einlanzerous/cook_book/issues/43)) ([c6ccf0e](https://github.com/Einlanzerous/cook_book/commit/c6ccf0eaec6ba2e7e35282974b1f6c4e9e844ef9))
* **mcp:** create_recipe takes description, notes, imageUrl, category and cuisine (COOK-69) ([#41](https://github.com/Einlanzerous/cook_book/issues/41)) ([2976947](https://github.com/Einlanzerous/cook_book/commit/2976947ed4d074f62280b605bb16f58c090b9e91))
* real photos for recipes and portraits, stored and sized by the app (COOK-19) ([#45](https://github.com/Einlanzerous/cook_book/issues/45)) ([1c8b124](https://github.com/Einlanzerous/cook_book/commit/1c8b124d766234677ac81d63bf8a6013d698a0aa))


### Bug Fixes

* scale ingredient ranges at both ends (COOK-56) ([#40](https://github.com/Einlanzerous/cook_book/issues/40)) ([61c410f](https://github.com/Einlanzerous/cook_book/commit/61c410f0a93e13465c4f239c50c8c2a456b9d59d))

## [2.7.0](https://github.com/Einlanzerous/cook_book/compare/v2.6.1...v2.7.0) (2026-11-29)


### Features

* **api:** serve the health contract on /healthz (SATL-119) ([#36](https://github.com/Einlanzerous/cook_book/issues/36)) ([b803742](https://github.com/Einlanzerous/cook_book/commit/b80374219ab5a849bfd0bbc5bcc37117da07c648))

## [2.6.1](https://github.com/Einlanzerous/cook_book/compare/v2.6.0...v2.6.1) (2026-11-23)


### Bug Fixes

* **web:** raise the browser floor to Firefox 160 (COOK-67) ([#34](https://github.com/Einlanzerous/cook_book/issues/34)) ([65d8537](https://github.com/Einlanzerous/cook_book/commit/65d8537c4044c4a47e7d0e1379621c6c37a4f423))

## [2.6.0](https://github.com/Einlanzerous/cook_book/compare/v2.5.0...v2.6.0) (2026-11-20)


### Features

* **api:** accept schema.org/Recipe JSON-LD in create_recipe and REST import (COOK-14) ([#31](https://github.com/Einlanzerous/cook_book/issues/31)) ([99fed6f](https://github.com/Einlanzerous/cook_book/commit/99fed6fce6be0636fa8a2bf38537146413f53c11))


### Bug Fixes

* **web:** frontend quality pass, native picker dialog, reduced motion (COOK-65) ([#33](https://github.com/Einlanzerous/cook_book/issues/33)) ([edd15f4](https://github.com/Einlanzerous/cook_book/commit/edd15f45fed4b9d39161c0260e71c51d26de9bfb))

## [2.5.0](https://github.com/Einlanzerous/cook_book/compare/v2.4.1...v2.5.0) (2026-11-19)


### Features

* **connect:** Connect screen with client configs and health test (COOK-15) ([#29](https://github.com/Einlanzerous/cook_book/issues/29)) ([eaa31bd](https://github.com/Einlanzerous/cook_book/commit/eaa31bd1567fb0c428753ea9a0aff09ea86cdf50))

## [2.4.1](https://github.com/Einlanzerous/cook_book/compare/v2.4.0...v2.4.1) (2026-11-16)


### Bug Fixes

* **recipe:** extend the quantity tint band across the checkbox column (COOK-61) ([#27](https://github.com/Einlanzerous/cook_book/issues/27)) ([a9aa904](https://github.com/Einlanzerous/cook_book/commit/a9aa9044c6ae93a0feb43e042f3e0c2dc6e5a4bc))

## [2.4.0](https://github.com/Einlanzerous/cook_book/compare/v2.3.0...v2.4.0) (2026-11-16)


### Features

* **mcp:** Commonplace MCP server for the heitan gateway (COOK-49) ([#24](https://github.com/Einlanzerous/cook_book/issues/24)) ([0a4e2a5](https://github.com/Einlanzerous/cook_book/commit/0a4e2a5e22d75b844d271bfaf417e5f7af977653))


### Bug Fixes

* **recipe:** fixed-width tinted quantity column, aligned names (COOK-57) ([#26](https://github.com/Einlanzerous/cook_book/issues/26)) ([cc352e3](https://github.com/Einlanzerous/cook_book/commit/cc352e308b8b9c5d85d9559ae99931b8afa95607))

## [2.3.0](https://github.com/Einlanzerous/cook_book/compare/v2.2.0...v2.3.0) (2026-11-16)


### Features

* **api:** recipe service layer and search filters (COOK-47) ([#22](https://github.com/Einlanzerous/cook_book/issues/22)) ([26bae8e](https://github.com/Einlanzerous/cook_book/commit/26bae8e14eca6c7b4806f21ec90d43d50faf533e))


### Bug Fixes

* **quantity:** one shared parsing and scaling module (COOK-48) ([#21](https://github.com/Einlanzerous/cook_book/issues/21)) ([cbaed82](https://github.com/Einlanzerous/cook_book/commit/cbaed82fde25f48561824faea39cabeda314c551))

## [2.2.0](https://github.com/Einlanzerous/cook_book/compare/v2.1.2...v2.2.0) (2026-11-08)


### Features

* **api:** harden public reads: caps, query-shape 400s, generic 500, noindex (COOK-41) ([#19](https://github.com/Einlanzerous/cook_book/issues/19)) ([da353be](https://github.com/Einlanzerous/cook_book/commit/da353be15d25b863398f7ab31aca8df83912a79d))

## [2.1.2](https://github.com/Einlanzerous/cook_book/compare/v2.1.1...v2.1.2) (2026-11-08)


### Bug Fixes

* **ui:** green favicon to match the redesign (COOK-40) ([#17](https://github.com/Einlanzerous/cook_book/issues/17)) ([5121580](https://github.com/Einlanzerous/cook_book/commit/51215804e9c879a4e3fb07e6a06ed021cb5a2913))

## [2.1.1](https://github.com/Einlanzerous/cook_book/compare/v2.1.0...v2.1.1) (2026-11-08)


### Bug Fixes

* **ui:** show 'Filed as' and Sign out in the footer (COOK-39) ([#15](https://github.com/Einlanzerous/cook_book/issues/15)) ([25fb638](https://github.com/Einlanzerous/cook_book/commit/25fb63814aa96832da947fa8bd08957b5ca0b105))

## [2.1.0](https://github.com/Einlanzerous/cook_book/compare/v2.0.0...v2.1.0) (2026-11-08)


### Features

* **auth:** contributor identity and gated writes (COOK-23) ([#13](https://github.com/Einlanzerous/cook_book/issues/13)) ([2e42e7a](https://github.com/Einlanzerous/cook_book/commit/2e42e7a2738b9cfde0bc7b110a95cb4eac893d6b))

## [2.0.0](https://github.com/Einlanzerous/cook_book/compare/v1.2.1...v2.0.0) (2026-11-07)


### Features

* **ui:** rebuild the app to the Commonplace design (COOK-1) ([#10](https://github.com/Einlanzerous/cook_book/issues/10)) ([92ebbe4](https://github.com/Einlanzerous/cook_book/commit/92ebbe4167366bf544c454c6e4671a0fe6c95303))


### Miscellaneous Chores

* release 2.0.0 ([bf31366](https://github.com/Einlanzerous/cook_book/commit/bf31366ffa9862a78267831a5184c07905d1cff1))

## [1.2.1](https://github.com/Einlanzerous/cook_book/compare/v1.2.0...v1.2.1) (2026-09-11)


### Bug Fixes

* **deploy:** build and run on node 24, not the EOL node 20 (SERV-170) ([#6](https://github.com/Einlanzerous/cook_book/issues/6)) ([3ca3f58](https://github.com/Einlanzerous/cook_book/commit/3ca3f58a6bc0eb49612c2718c28860e4ab6c1c41))

## [1.2.0](https://github.com/Einlanzerous/cook_book/compare/v1.1.1...v1.2.0) (2026-08-23)


### Features

* **health:** report version and sha on /api/health (SERV-128) ([#4](https://github.com/Einlanzerous/cook_book/issues/4)) ([08b870c](https://github.com/Einlanzerous/cook_book/commit/08b870ccfe85404347e3d3cccbf6804d3c581d99))

## [1.1.1](https://github.com/Einlanzerous/cook_book/compare/v1.1.0...v1.1.1) (2026-02-17)


### Bug Fixes

* Correctly apply migrations on app start ([831c394](https://github.com/Einlanzerous/cook_book/commit/831c394d1768960891d549c87d73210a068b38b2))

## [1.1.0](https://github.com/Einlanzerous/cook_book/compare/v1.0.0...v1.1.0) (2026-02-17)


### Features

* Trigger jobs in construct-server ([2911abf](https://github.com/Einlanzerous/cook_book/commit/2911abf16c4ae3e20a77b0539bc4afc4105d6078))


### Bug Fixes

* Get correct version of openssl ([7c8e96b](https://github.com/Einlanzerous/cook_book/commit/7c8e96b2c7f20d73de51f89458e2f1284eec4823))

## 1.0.0 (2026-02-16)


### Features

* Support CI/CD and docker containers, prepare for imperial-construct ([26872a3](https://github.com/Einlanzerous/cook_book/commit/26872a3a67a9eca96ba443daaf640cd00a4eb3ae))
