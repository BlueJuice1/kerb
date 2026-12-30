const I = {
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  line: '<circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/><path d="M6.400 17.600L17.600 6.400"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>', fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  locate: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', hill: '<path d="M2 19L9 7l4 6 3-4 6 10z"/>',
  undo: '<path d="M4 9h10a5 5 0 0 1 0 10H9M8 5L4 9l4 4"/>', redo: '<path d="M20 9H10a5 5 0 0 0 0 10h5M16 5l4 4-4 4"/>', clear: '<path d="M6 6l12 12M18 6L6 18"/>',
  save: '<path d="M6 3h12v18l-6-5-6 5z"/>',
  gear: '<path d="M10.2 5.1L10.4 2.3L13.6 2.3L13.8 5.1L15.6 5.9L17.7 4.0L20.0 6.3L18.1 8.5L18.9 10.2L21.7 10.4L21.7 13.6L18.9 13.8L18.1 15.5L20.0 17.7L17.7 20.0L15.6 18.1L13.8 18.9L13.6 21.7L10.4 21.7L10.2 18.9L8.5 18.1L6.3 20.0L4.0 17.7L5.9 15.5L5.1 13.8L2.3 13.6L2.3 10.4L5.1 10.2L5.9 8.4L4.0 6.3L6.3 4.0L8.4 5.9z"/><circle cx="12" cy="12" r="3"/>',
  routes: '<circle cx="5.5" cy="19" r="2.3"/><circle cx="18.5" cy="5" r="2.3"/><path d="M7.8 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7.200"/>',
  snap: '<circle cx="5" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/><path d="M5 17v-3.500a2 2 0 0 1 2-2h10a2 2 0 0 0 2-2V7"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pin: '<path d="M12 21s7-6.5 7-11.5a7 7 0 0 0-14 0C5 14.5 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.3"/>', back: '<path d="M15 5l-7 7 7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', tick: '<path d="M5 13l4 4L19 7"/>',
};
export const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
export const logo = '<svg viewBox="0 0 100 100" role="img" aria-label="Kerb"><rect width="100" height="100" rx="26" fill="#000"/><path d="M26 25v50M41 25v50" stroke="#5FD488" stroke-width="8.5" stroke-linecap="round"/><path d="M74 25L56 50L74 75" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const dots = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
