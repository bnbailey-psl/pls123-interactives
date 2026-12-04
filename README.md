# PLS 123 interactives

Browser-based activities for PLS 123 lectures, published with GitHub Pages.

## Layout

```
index.html                    course landing page (add a card per activity)
assets/css/base.css           shared styles, light/dark palette
assets/js/plot.js             small dependency-free SVG chart helper
assets/js/fit.js              Levenberg–Marquardt nonlinear least squares
lecture01-growth-fitting/     Lecture 1: fitting growth models to Hall et al. (1995)
```

Each activity is a folder with its own `index.html`. Everything is static, so no build step is needed.

## Run locally

ES modules don't load from `file://`, so serve the folder:

```
python3 -m http.server 8000
```

then open http://localhost:8000/.
