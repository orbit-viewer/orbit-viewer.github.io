# Contributing to OrbiT

Bug reports, ideas and pull requests are welcome.

## Report a bug or ask for a feature

Open a [GitHub issue](https://github.com/orbit-viewer/orbit-viewer.github.io/issues/new/choose). If you have no GitHub account, use **Request a feature** in the app or email <orbitgenomeviewer@gmail.com>.

Issues are public, so please do not attach unpublished data. A few made-up lines that show the problem are usually enough.

## Run it locally

You need a modern browser and Python 3.

```
git clone https://github.com/orbit-viewer/orbit-viewer.github.io.git OrbiT
cd OrbiT
python3 scripts/serve.py
```

There is no build step. Edit a file in `src/` and reload the page.

## Run the tests

You need Node.js (the tests on GitHub use version 22).

```
npm ci
npm test
```

If you change the bundled bigWig reader, run `npm run vendor` and commit the result in `vendor/`.

## Send a pull request

1. Fork the repository and make a branch.
2. Keep the change to one thing, and add a test when you change behaviour.
3. Run `npm test`.
4. Add a line under "Unreleased" in `CHANGELOG.md` if users will notice the change.
5. Open the pull request and say what it changes and why.

By contributing you agree that your work is released under the [MIT License](LICENSE) and that you will follow the [Code of Conduct](CODE_OF_CONDUCT.md).
