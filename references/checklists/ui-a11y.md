# UI & Accessibility Checklist

Consulted automatically when changed paths touch frontend components, stylesheets, or landing pages.

- **Responsive integrity**: Verified at desktop (`>= 1280px`) and mobile (`375px`) with zero horizontal overflow (`scrollWidth <= innerWidth`).
- **Semantic controls**: Native `<button>`, `<a>`, `<label>`, and keyboard focus states work without JS hacks; `aria-expanded` / `aria-selected` reflect interactive state.
- **Contrast & empty states**: Text contrast meets `>= 4.5:1`; loading, empty, and error states render clearly without crashing.
- **Zero console noise**: Real browser verification finishes with zero uncaught exceptions or failed asset requests.
