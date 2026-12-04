# Ars Magica Books for Foundry VTT

[![AI-DECLARATION: assist](https://img.shields.io/badge/䷼%20AI--DECLARATION-assist-fef9c3?labelColor=fef9c3)](https://ai-declaration.md)

The [Ars Magica Open License books](https://github.com/OriginalMadman/Ars-Magica-Open-License)
(the `books/` submodule) turned into Foundry VTT modules for the
[arm5e system](https://foundryvtt.com/packages/arm5e).

This repository builds many modules: a module per book, or per group of books where
grouping makes sense (Realms of Power, Houses of Hermes, …). See `config/modules.json`.


```sh
git submodule update --init      # the books
npm install
npm test
npm run build                                # every module into dist/ (reads ../arm5e-compendia to link Items)
npm run build -- --module arm5e-books-core   # just one module
npm run convert -- --book hooks --report     # one book's journal JSON into build/unpacked/books
```

Each CLI documents its flags in its header comment.

## License

The book text is © Trident, Inc. d/b/a Atlas Games®, under
[CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/);
see the submodule's LICENSE.
