# PDF merger

A one-page app that merges PDFs into one file for printing.

- Files are read and merged in your browser. They are never uploaded, and the page keeps nothing after you close it. A content security policy in `index.html` blocks the page's scripts from making network requests.
- **Keep each file on its own sheets** is on by default. It adds a blank page after any file with an odd number of pages, so two files never share a sheet when you print double-sided. Turn it off for single-sided printing.
- Print the merged file at one page per side.

## Run it

Open `index.html` in a browser. There is no build step.

## Publish it

In the repository settings, open **Pages** and deploy from the `main` branch, `/ (root)` folder.

## Library

`vendor/pdf-lib.min.js` is [@cantoo/pdf-lib](https://www.npmjs.com/package/@cantoo/pdf-lib) 2.11.1 (MIT licence).
