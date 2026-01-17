// popup.js - lógica para guardar/editar/eliminar notas usando chrome.storage.local
import { getNotes, saveNotes } from './utils.js';
import browserAPI from './browser-api.js';
import { uploadNotesToDrive, downloadNotesFromDrive, getAuthTokenAndInfo, removeAuthToken } from './drive-sync.js';

const titleEl = document.getElementById('title');
const contentEl = document.getElementById('content');
const charCounterEl = document.getElementById('char-counter');
const saveBtn = document.getElementById('saveBtn');
const editorTitleEl = document.getElementById('editor-title');
const newBtn = document.getElementById('newBtn');
const notesList = document.getElementById('notesList');
const statusEl = document.getElementById('status');
const trashList = document.getElementById('trashList');
const emptyTrashBtn = document.getElementById('empty-trash-btn');

const loginBtn = document.getElementById('login-btn');
const uploadBtn = document.getElementById('upload-btn');
const syncLoadingMsg = document.getElementById('sync-loading-msg');
const downloadBtn = document.getElementById('download-btn');
const syncLoggedOutMsg = document.getElementById('sync-logged-out-msg');

const userProfileEl = document.getElementById('user-profile');
const loginPromptEl = document.getElementById('login-prompt');
const userAvatarEl = document.getElementById('user-avatar');
const userEmailEl = document.getElementById('user-email');
const userNameEl = document.getElementById('user-name');
const logoutBtn = document.getElementById('logout-btn');
const autoSyncToggle = document.getElementById('auto-sync-toggle');

const tabs = document.querySelectorAll('.tab-button');
const tabPanels = document.querySelectorAll('.tab-panel');
const searchInput = document.getElementById('search-input');
const settingsBtn = document.getElementById('settings-btn');
const settingsDropdown = document.getElementById('settings-dropdown');
const versionSpan = document.getElementById('extension-version');
const themeSelector = document.getElementById('theme-selector');
const exportBtn = document.getElementById('export-btn');
const importBtn = document.getElementById('import-btn');
const importFileInput = document.getElementById('import-file-input');
const viewToggleBtn = document.getElementById('view-toggle-btn');
const viewIconCompact = document.getElementById('view-icon-compact');
const viewIconExpanded = document.getElementById('view-icon-expanded');

let editingId = null;
let statusTimeout = null;
let isAutoSyncEnabled = false;
let isLoggedIn = false;
let isCompactView = false;

function switchTab(targetTab) {
  tabs.forEach(tab => {
    tab.classList.toggle('active', tab.dataset.tab === targetTab);
  });
  tabPanels.forEach(panel => {
    panel.classList.toggle('active', panel.id === `tab-${targetTab}`);
  });
}

tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    const targetTab = tab.dataset.tab;
    switchTab(targetTab);
    if (targetTab === 'trash') {
      renderTrash();
    } else if (targetTab === 'history') {
      renderNotes(searchInput.value);
    }
  });
});

// Helper para escapar HTML y prevenir XSS
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Helper para resaltar texto
function highlightText(text, term) {
  const escapedText = escapeHtml(text || '');
  if (!term) return escapedText;
  // Escapar caracteres especiales de regex
  const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escapedTerm})`, 'gi');
  return escapedText.replace(regex, '<span class="highlight">$1</span>');
}

function createNoteListItem(note, highlightTerm = '', isTrash = false) {
  const openNoteForEditing = () => {
    if (isTrash) return;
    editingId = note.id;
    titleEl.value = note.title;
    contentEl.value = note.content;
    editorTitleEl.textContent = 'Editando nota';
    newBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> Cancelar';
    status('Editando nota...', 'info', -1);
    switchTab('create');
    titleEl.focus();
    renderNotes(); // Re-render para mostrar el resaltado
  };

  const li = document.createElement('li');
  // Ajuste de clases
  li.className = `noteItem ${!isTrash && note.id === editingId ? 'editing' : ''} ${!isTrash && note.pinned ? 'pinned' : ''}`;

  const titleRow = document.createElement('div');
  titleRow.className = 'noteTitle';

  const titleContainer = document.createElement('div');
  titleContainer.style.display = 'flex';
  titleContainer.style.alignItems = 'center';

  const tspan = document.createElement('span');
  tspan.innerHTML = highlightText(note.title || '(Sin título)', highlightTerm);
  titleContainer.appendChild(tspan);

  // Indicador de nota fijada (oculto en papelera)
  if (!isTrash && note.pinned) {
    const pinIndicator = document.createElement('span');
    pinIndicator.className = 'pin-indicator';
    pinIndicator.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="M12 2L12 12"/><circle cx="12" cy="17" r="5"/></svg> Fijada';
    titleContainer.appendChild(pinIndicator);
  }

  const timeSpan = document.createElement('span');
  timeSpan.className = 'fs-small text-muted';
  const dateObj = new Date(isTrash && note.deletedAt ? note.deletedAt : note.updatedAt);
  timeSpan.textContent = isTrash ? `Borrada: ${dateObj.toLocaleString()}` : dateObj.toLocaleString();

  titleRow.appendChild(titleContainer);
  titleRow.appendChild(timeSpan);
  if (!isTrash) titleRow.addEventListener('click', openNoteForEditing);

  const text = document.createElement('div');
  text.className = 'noteText';
  text.innerHTML = highlightText(note.content || '', highlightTerm);
  if (!isTrash) text.addEventListener('click', openNoteForEditing);

  const controls = document.createElement('div');
  controls.className = 'noteControls';

  if (isTrash) {
    // === CONTROLES DE PAPELERA ===

    // Botón Restaurar
    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'btn-icon';
    restoreBtn.title = 'Restaurar nota';
    restoreBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--success)"><polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path></svg>';
    restoreBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const notes = await getNotes();
      const noteToRestore = notes.find(n => n.id === note.id);
      if (noteToRestore) {
        delete noteToRestore.deletedAt;
        await saveNotes(notes);
        renderTrash(); // Actualizar papelera
        renderNotes(searchInput.value); // Actualizar historial en segundo plano
        status('Nota restaurada.', 'success');
      }
    });
    controls.appendChild(restoreBtn);

    // Botón Borrar Permanentemente
    const deleteForeverBtn = document.createElement('button');
    deleteForeverBtn.className = 'btn-icon delete';
    deleteForeverBtn.title = 'Eliminar permanentemente';
    deleteForeverBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;
    deleteForeverBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Esta acción no se puede deshacer. ¿Eliminar definitivamente?')) return;
      li.classList.add('fade-out');
      setTimeout(async () => {
        const notes = await getNotes();
        const filtered = notes.filter(x => x.id !== note.id);
        await saveNotes(filtered);
        renderTrash();
        status('Nota eliminada permanentemente.', 'danger');
      }, 380);
    });
    controls.appendChild(deleteForeverBtn);

  } else {
    // === CONTROLES NORMALES ===

    // Pin
    const pinBtn = document.createElement('button');
    pinBtn.className = `btn-icon pin ${note.pinned ? 'pinned' : ''}`;
    pinBtn.title = note.pinned ? 'Desfijar nota' : 'Fijar nota';
    pinBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="${note.pinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2z"/></svg>`;
    pinBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const notes = await getNotes();
      const noteToUpdate = notes.find(n => n.id === note.id);
      if (noteToUpdate) {
        noteToUpdate.pinned = !noteToUpdate.pinned;
        await saveNotes(notes);
        renderNotes(searchInput.value);
        status(noteToUpdate.pinned ? 'Nota fijada' : 'Nota desfijada', 'success');
      }
    });
    controls.appendChild(pinBtn);

    // Editar
    const openBtn = document.createElement('button');
    openBtn.className = 'btn-icon';
    openBtn.title = 'Editar nota';
    openBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>`;
    openBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openNoteForEditing();
    });
    controls.appendChild(openBtn);

    // Mover a papelera
    const delBtn = document.createElement('button');
    delBtn.className = 'btn-icon delete';
    delBtn.title = 'Mover a papelera';
    delBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      // Animación
      li.classList.add('fade-out');
      setTimeout(async () => {
        const notes = await getNotes();
        const noteToDelete = notes.find(n => n.id === note.id);
        if (noteToDelete) {
          noteToDelete.deletedAt = Date.now(); // Marca como borrada
          noteToDelete.pinned = false; // Desfijar al borrar
          await saveNotes(notes);
          renderNotes(searchInput.value);
          if (editingId === note.id) clearEditor();
          status('Nota movida a la papelera.', 'info');
        }
      }, 380);
    });
    controls.appendChild(delBtn);
  }

  li.appendChild(titleRow);
  li.appendChild(text);
  li.appendChild(controls);

  return li;
}

async function renderNotes(filterText = '') {
  const notes = await getNotes();
  notesList.innerHTML = '';

  const lowerCaseFilter = filterText.toLowerCase();
  // Filtrar solo notas NO borradas (!deletedAt)
  const filteredNotes = notes.filter(note =>
    !note.deletedAt &&
    (note.title.toLowerCase().includes(lowerCaseFilter) ||
      note.content.toLowerCase().includes(lowerCaseFilter))
  );

  if (filteredNotes.length === 0) {
    const emptyState = document.createElement('li');
    emptyState.className = 'empty-state';
    emptyState.innerHTML = `
      <div class="empty-state-icon">
        <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity: 0.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/>
          <line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
      </div>
      <h3>${filterText ? 'Sin resultados' : '¡Empieza a escribir!'}</h3>
      <p class="text-muted">${filterText ? 'No hay notas que coincidan con tu búsqueda.' : 'Crea tu primera nota para organizar tus ideas.'}</p>
      ${!filterText ? '<button class="create-first-note-btn">✨ Crear mi primera nota</button>' : ''}
    `;
    notesList.appendChild(emptyState);

    const createBtn = emptyState.querySelector('.create-first-note-btn');
    if (createBtn) {
      createBtn.addEventListener('click', () => {
        switchTab('create');
        titleEl.focus();
      });
    }
    return;
  }
  // Ordenar: primero las fijadas, luego por fecha
  filteredNotes.sort((a, b) => {
    // Las notas fijadas van primero
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    // Dentro del mismo grupo, ordenar por fecha (más recientes primero)
    return b.updatedAt - a.updatedAt;
  });

  // Aplicar clase de vista compacta si está activa
  notesList.classList.toggle('compact', isCompactView);

  for (const note of filteredNotes) {
    notesList.appendChild(createNoteListItem(note, filterText, false));
  }
}

async function renderTrash() {
  const notes = await getNotes();
  trashList.innerHTML = '';

  // Filtrar solo notas borradas
  const trashNotes = notes.filter(note => note.deletedAt);

  if (trashNotes.length === 0) {
    trashList.innerHTML = `
      <li class="empty-state">
        <div class="empty-state-icon">
          <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity: 0.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
        </div>
        <h3>Papelera vacía</h3>
        <p class="text-muted">No hay notas eliminadas.</p>
      </li>
    `;
    emptyTrashBtn.style.display = 'none';
    return;
  }

  emptyTrashBtn.style.display = 'inline-flex';

  // Ordenar por fecha de borrado (más recientes primero)
  trashNotes.sort((a, b) => b.deletedAt - a.deletedAt);

  for (const note of trashNotes) {
    trashList.appendChild(createNoteListItem(note, '', true));
  }
}

emptyTrashBtn.addEventListener('click', async () => {
  if (!confirm('¿Estás seguro de que quieres vaciar la papelera? Esta acción no se puede deshacer.')) return;

  const notes = await getNotes();
  const keptNotes = notes.filter(n => !n.deletedAt);
  await saveNotes(keptNotes);
  renderTrash();
  status('Papelera vaciada.', 'success');
});

function status(text, type = 'info', timeout = 2000) {
  clearTimeout(statusTimeout); // Limpiar temporizador anterior
  statusEl.textContent = text || '';
  statusEl.className = `status ${type}`; // Aplicar clase para el color
  if (timeout !== -1) { // Usar -1 para un mensaje persistente
    statusTimeout = setTimeout(() => {
      statusEl.textContent = '';
      statusEl.className = 'status';
    }, timeout);
  }
}

function clearEditor() {
  editingId = null;
  titleEl.value = '';
  contentEl.value = '';
  editorTitleEl.textContent = 'Nueva Nota';
  newBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg> Limpiar';
  titleEl.classList.remove('invalid');
  contentEl.classList.remove('invalid');
  charCounterEl.textContent = '0 caracteres';
  status('Editor limpio.', 'info');
  renderNotes(); // Re-render para quitar cualquier resaltado
}

/**
 * Gestiona el estado de un botón durante una operación asíncrona.
 * @param {HTMLButtonElement} button - El botón a gestionar.
 * @param {boolean} isLoading - Si la operación está cargando.
 * @param {string} [loadingText='Cargando...'] - Texto a mostrar durante la carga.
 */
function setButtonLoading(button, isLoading, loadingText = 'Cargando...') {
  if (isLoading) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.textContent = loadingText;
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalText;
  }
}

saveBtn.addEventListener('click', async () => {
  const title = titleEl.value.trim();
  const content = contentEl.value.trim();

  titleEl.classList.remove('invalid');
  contentEl.classList.remove('invalid');

  // Remover animación de error si existe
  titleEl.parentElement.classList.remove('shake');

  if (!title && !content) {
    titleEl.classList.add('invalid');
    contentEl.classList.add('invalid');
    // Añadir animación de "shake" para feedback visual
    titleEl.parentElement.classList.add('shake');
    status('La nota está vacía. Escribe algo.', 'danger');
    return;
  }
  setButtonLoading(saveBtn, true, 'Guardando...');

  const notes = await getNotes();
  const now = Date.now();

  if (editingId) {
    const noteToUpdate = notes.find(n => n.id === editingId);
    if (noteToUpdate) {
      noteToUpdate.title = title;
      noteToUpdate.content = content;
      noteToUpdate.updatedAt = now;
    } // Si no se encuentra, no hacemos nada, el editor se limpiará.
  } else {
    // Crear nueva nota
    notes.push({
      id: crypto.randomUUID(), // Usar UUID para IDs únicos
      title,
      content,
      createdAt: now,
      updatedAt: now
    });
  }

  try {
    await saveNotes(notes);
    renderNotes();
    status('Nota guardada.', 'success');

    if (isLoggedIn && isAutoSyncEnabled) {
      uploadNotesToDrive(notes).then(() => status('Nota sincronizada con Drive.', 'success', 1500));
    }

    clearEditor();
    switchTab('history');
  } finally {
    setButtonLoading(saveBtn, false);
  }
});

newBtn.addEventListener('click', () => {
  clearEditor();
  switchTab('create');
  titleEl.focus();
});

searchInput.addEventListener('input', (e) => {
  renderNotes(e.target.value);
});

// Toggle de vista compacta/extendida
viewToggleBtn.addEventListener('click', async () => {
  isCompactView = !isCompactView;
  viewIconCompact.style.display = isCompactView ? 'none' : 'block';
  viewIconExpanded.style.display = isCompactView ? 'block' : 'none';
  await browserAPI.storage.sync.set({ compactView: isCompactView });
  renderNotes(searchInput.value);
});

settingsBtn.addEventListener('click', (e) => {
  e.stopPropagation(); // Evita que el clic se propague al listener del documento
  const isHidden = settingsDropdown.style.display === 'none';
  settingsDropdown.style.display = isHidden ? 'block' : 'none';
});

// Cierra el menú si se hace clic en cualquier otro lugar
document.addEventListener('click', (e) => {
  const settingsContainer = document.getElementById('settings-container');
  // Si el clic fue fuera del contenedor de ajustes, cierra el menú
  if (!settingsContainer.contains(e.target)) {
    settingsDropdown.style.display = 'none';
  }
});

themeSelector.addEventListener('change', (e) => {
  const selectedTheme = e.target.value;
  applyTheme(selectedTheme);
  browserAPI.storage.sync.set({ theme: selectedTheme });
});

function applyTheme(theme) {
  const docEl = document.documentElement;
  docEl.classList.remove('theme-light', 'theme-dark', 'theme-system');
  if (theme === 'light') {
    docEl.classList.add('theme-light');
  } else if (theme === 'dark') {
    docEl.classList.add('theme-dark');
  } else {
    docEl.classList.add('theme-system');
  }
}

exportBtn.addEventListener('click', async () => {
  const notes = await getNotes();
  const notesJSON = JSON.stringify(notes, null, 2);
  const blob = new Blob([notesJSON], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const date = new Date().toISOString().slice(0, 10);
  a.download = `notas-export-${date}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  status('Notas exportadas con éxito.', 'success');
});

importBtn.addEventListener('click', () => {
  importFileInput.click();
});

importFileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const importedNotes = JSON.parse(event.target.result);
      if (!Array.isArray(importedNotes)) {
        throw new Error('El archivo no contiene un array de notas válido.');
      }

      // Lógica de fusión inteligente
      const localNotes = await getNotes();
      const notesMap = new Map();

      [...localNotes, ...importedNotes].forEach(note => {
        if (!note.id || !note.updatedAt) return; // Ignorar notas malformadas
        const existing = notesMap.get(note.id);
        if (!existing || note.updatedAt > existing.updatedAt) {
          notesMap.set(note.id, note);
        }
      });

      const mergedNotes = Array.from(notesMap.values());
      await saveNotes(mergedNotes);
      await renderNotes();
      status(`${importedNotes.length} notas importadas y fusionadas.`, 'success');
      switchTab('history');

    } catch (error) {
      status(`Error al importar: ${error.message}`, 'danger', 5000);
    }
  };
  reader.readAsText(file);
});

contentEl.addEventListener('input', () => {
  const text = contentEl.value;
  const charCount = text.length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  charCounterEl.textContent = `${wordCount} palabras · ${charCount} caracteres`;
});

// ===== ATAJOS DE TECLADO =====
document.addEventListener('keydown', (e) => {
  // Ctrl+S o Cmd+S: Guardar nota
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    if (document.getElementById('tab-create').classList.contains('active')) {
      saveBtn.click();
    }
  }

  // Ctrl+N o Cmd+N: Nueva nota
  if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
    e.preventDefault();
    clearEditor();
    switchTab('create');
    titleEl.focus();
  }

  // Escape: Cancelar edición o limpiar
  if (e.key === 'Escape') {
    if (editingId) {
      clearEditor();
      switchTab('history');
    } else if (document.getElementById('tab-create').classList.contains('active')) {
      if (titleEl.value || contentEl.value) {
        clearEditor();
      } else {
        switchTab('history');
      }
    }
    // Cerrar menú de settings si está abierto
    settingsDropdown.style.display = 'none';
  }
});

/**
 * Muestra el estado de la conexión en la pestaña de sincronización.
 * @param {boolean} isConnected - Si el usuario está conectado.
 * @param {Object} [userInfo] - La información del perfil del usuario si está conectado.
 */
function updateSyncUI(isConnected, userInfo = null) {
  isLoggedIn = isConnected;
  syncLoadingMsg.style.display = 'none';
  loginPromptEl.style.display = 'none';
  userAvatarEl.classList.remove('loading');

  const syncActionsEl = document.getElementById('sync-actions');
  if (isConnected) {
    userAvatarEl.src = userInfo.picture || '';
    userNameEl.textContent = `Bienvenido, ${userInfo.given_name || 'Usuario'}`;
    userEmailEl.textContent = userInfo.email || '';
    userProfileEl.style.display = 'flex';
    loginPromptEl.style.display = 'none';
    uploadBtn.style.display = 'inline-block';
    logoutBtn.style.display = 'block';
    downloadBtn.style.display = 'inline-block';
    syncActionsEl.style.display = 'flex';
    syncLoggedOutMsg.style.display = 'none';
  } else {
    userProfileEl.style.display = 'none';
    loginPromptEl.style.display = 'block';
    uploadBtn.style.display = 'none'; // Ocultar si no está logueado
    downloadBtn.style.display = 'none';
    syncActionsEl.style.display = 'none';
    syncLoggedOutMsg.style.display = 'block';
  }
}

/**
 * Intenta iniciar sesión en Google Drive de forma interactiva.
 * @returns {Promise<boolean>} `true` si el login fue exitoso, `false` en caso contrario.
 */
async function loginToDrive() {
  console.log("Intentando login interactivo...");
  syncLoadingMsg.style.display = 'block';
  userAvatarEl.classList.add('loading');

  try {
    const { userInfo } = await getAuthTokenAndInfo(true); // Pide login interactivo
    console.log("Login exitoso.");
    updateSyncUI(true, userInfo);
    return true;
  } catch (error) {
    console.error("Error durante el login interactivo:", error);
    updateSyncUI(false); // Mostrar estado desconectado
    if (error.message.includes('Function unsupported')) {
      const operaErrorMsg = "Error en Opera: Instala el complemento 'Install Chrome Extensions' y reinicia el navegador.";
      status(operaErrorMsg, 'danger', 10000);
    } else if (!error.message.includes('user did not approve access')) {
      // No mostrar error si el usuario simplemente cerró la ventana de login
      status(`Error de conexión: ${error.message}`, 'danger', 5000);
    }
    return false;
  } finally {
    syncLoadingMsg.style.display = 'none';
    userAvatarEl.classList.remove('loading');
  }
}

/**
 * Gestiona la activación de la pestaña de sincronización.
 * Si el usuario ya está conectado, no hace nada. Si no, intenta el login.
 */
async function handleSyncTabActivation() {
  const loginSuccess = await loginToDrive();

  // Si el login es exitoso y la sincronización automática está activada,
  // se iniciará una fusión segura de las notas.
  if (loginSuccess && isAutoSyncEnabled) {
    status('Login exitoso. Iniciando sincronización automática...', 'info');
    await autoSyncNotes();
  }
}

if (loginBtn) loginBtn.addEventListener('click', handleSyncTabActivation);

uploadBtn.addEventListener('click', async () => {
  if (!confirm('Esto sobrescribirá las notas en Google Drive con tus notas locales. ¿Deseas continuar?')) return;
  setButtonLoading(uploadBtn, true);
  try {
    status('Subiendo notas...', 'info', -1);
    const localNotes = await getNotes();
    await uploadNotesToDrive(localNotes);
    status('Notas subidas a Google Drive con éxito.', 'success');

    // --- Mejora de feedback visual ---
    uploadBtn.style.backgroundColor = 'var(--success-accent)';
    uploadBtn.textContent = '¡Subido!';
    setTimeout(() => {
      uploadBtn.style.backgroundColor = ''; // Revertir al color original
      setButtonLoading(uploadBtn, false); // Restaurar texto y estado
    }, 2000);
    // No llamamos a setButtonLoading aquí para controlar el estado manualmente

  } catch (error) {
    updateSyncUI(false); // Si hay error de token, reflejarlo en la UI
    console.error("Error al subir notas:", error);
    status(`Error al subir: ${error.message}`, 'danger', 5000);
    setButtonLoading(uploadBtn, false); // Restaurar en caso de error
  } finally {
    // El setButtonLoading se maneja en los bloques try/catch ahora
  }
});

/**
 * Lógica para descargar y guardar las notas.
 */
async function downloadNotes() {
  setButtonLoading(downloadBtn, true);
  status('Bajando notas...', 'info', -1);
  try {
    const driveNotes = await downloadNotesFromDrive();
    if (driveNotes) {
      await saveNotes(driveNotes);
      await renderNotes(); // Actualizar la lista en la pestaña de historial
      status('Notas bajadas de Google Drive con éxito.', 'success');
      // --- Mejora de feedback visual ---
      downloadBtn.style.backgroundColor = 'var(--success-accent)';
      downloadBtn.textContent = '¡Descargado!';
      setTimeout(() => {
        downloadBtn.style.backgroundColor = ''; // Revertir al color original
        setButtonLoading(downloadBtn, false); // Restaurar texto y estado
      }, 2000);
    } else {
      status('No se encontraron notas en Google Drive para bajar.', 'info');
      setButtonLoading(downloadBtn, false);
    }
  } catch (error) {
    updateSyncUI(false); // Si hay error de token, reflejarlo en la UI
    console.error("Error al bajar notas:", error);
    status(`Error al bajar: ${error.message}`, 'danger', 5000);
    setButtonLoading(downloadBtn, false); // Asegurarse de reactivar el botón en caso de error
  }
}

downloadBtn.addEventListener('click', async () => {
  if (!confirm('Esto reemplazará tus notas locales con las de Google Drive. ¿Deseas continuar?')) return;
  try {
    await downloadNotes();
  } catch (error) {
    updateSyncUI(false); // Si hay error de token, reflejarlo en la UI
    console.error("Error al bajar notas:", error);
    status(`Error al bajar: ${error.message}`, 'danger', 5000);
    setButtonLoading(downloadBtn, false); // Asegurarse de reactivar el botón en caso de error
  }
});

logoutBtn.addEventListener('click', async () => {
  if (!confirm('¿Deseas cerrar la sesión de Google?')) return;
  try {
    status('Cerrando sesión...', 'info', -1);
    await removeAuthToken();
    updateSyncUI(false);
    status('Sesión cerrada con éxito.', 'success');
  } catch (error) {
    console.error("Error al cerrar sesión:", error);
    status(`Error al cerrar sesión: ${error.message}`, 'danger', 5000);
  }
  // El botón de logout se oculta en updateSyncUI, no necesita reset.
});

autoSyncToggle.addEventListener('change', async (e) => {
  isAutoSyncEnabled = e.target.checked;
  await browserAPI.storage.sync.set({ autoSyncEnabled: isAutoSyncEnabled });
  if (isAutoSyncEnabled) {
    if (isLoggedIn) {
      status('Sincronización automática activada.', 'success');
      autoSyncNotes();
    } else {
      status('Inicia sesión para activar la sincronización.', 'info', -1);
      await handleSyncTabActivation(); // Iniciar login
    }
  } else {
    status('Sincronización automática desactivada.', 'info');
  }
});

/**
 * Comprueba el estado de la conexión de sincronización al inicio sin interacción del usuario.
 */
async function checkInitialSyncStatus() {
  try {
    userAvatarEl.classList.add('loading');
    // Intenta obtener el token sin mostrar popup de login.
    // Si el usuario ya ha dado permisos, esto funcionará.
    const { userInfo } = await getAuthTokenAndInfo(false);
    updateSyncUI(true, userInfo);
    // Una vez logueado, comprobar si la auto-sincronización debe ejecutarse
    if (isAutoSyncEnabled) {
      await autoSyncNotes();
    }
  } catch (error) {
    // Es normal que falle si el usuario no está conectado, no es necesario mostrar un error.
    console.log("Comprobación inicial: Usuario no conectado a Google Drive.", error.message);
    updateSyncUI(false);
  } finally {
    userAvatarEl.classList.remove('loading');
  }
}

/**
 * Sincroniza las notas fusionando las locales y las de Drive.
 */
async function autoSyncNotes() {
  if (!isLoggedIn || !isAutoSyncEnabled) return;

  status('Sincronizando notas...', 'info', -1);
  try {
    const localNotes = await getNotes();
    const driveNotes = await downloadNotesFromDrive();

    if (!driveNotes) { // No hay notas en drive, subir las locales
      await uploadNotesToDrive(localNotes);
      status('Notas locales subidas a Drive.', 'success');
      return;
    }

    // Lógica de fusión
    const notesMap = new Map();
    [...localNotes, ...driveNotes].forEach(note => {
      const existing = notesMap.get(note.id);
      if (!existing || note.updatedAt > existing.updatedAt) {
        notesMap.set(note.id, note);
      }
    });

    const mergedNotes = Array.from(notesMap.values());
    await saveNotes(mergedNotes); // Guardar localmente
    await uploadNotesToDrive(mergedNotes); // Subir a Drive
    await renderNotes();
    status('Notas sincronizadas con éxito.', 'success');

    // --- Mejora de feedback visual para auto-sync ---
    const syncOptionEl = document.querySelector('.sync-option');
    if (syncOptionEl) {
      syncOptionEl.classList.add('success');
      setTimeout(() => {
        syncOptionEl.classList.remove('success');
      }, 2000);
    }

  } catch (error) {
    status(`Error de sincronización: ${error.message}`, 'danger', 5000);
  }
}

/**
 * Función principal de inicialización.
 * Se ejecuta cuando el DOM está completamente cargado.
 */
async function init() {
  // 0. Cargar configuración de auto-sincronización
  const { autoSyncEnabled } = await browserAPI.storage.sync.get({ autoSyncEnabled: false });
  isAutoSyncEnabled = autoSyncEnabled;
  autoSyncToggle.checked = isAutoSyncEnabled;

  // Cargar preferencia de tema
  const { theme, compactView } = await browserAPI.storage.sync.get({ theme: 'system', compactView: false });
  themeSelector.value = theme;
  applyTheme(theme);

  // Cargar preferencia de vista compacta
  isCompactView = compactView;
  viewIconCompact.style.display = isCompactView ? 'none' : 'block';
  viewIconExpanded.style.display = isCompactView ? 'block' : 'none';

  // 1. Renderizar la lista de notas en la pestaña de historial.
  charCounterEl.textContent = `${contentEl.value.length} caracteres`;
  renderNotes();

  // Cargar versión de la extensión
  if (versionSpan) {
    const manifest = browserAPI.runtime.getManifest();
    versionSpan.textContent = manifest.version;
  }

  // 2. Comprobar el estado de la conexión de Google Drive en segundo plano.
  await checkInitialSyncStatus();

  // 3. Asegurarse de que la pestaña correcta esté visible al inicio.
  // (El HTML ya define 'history' como activa, pero esto lo haría más robusto si cambiara)
  // switchTab('history');
}

// Esperar a que el DOM esté completamente cargado para ejecutar el script.
// Esto asegura que todos los elementos HTML están disponibles.
document.addEventListener('DOMContentLoaded', init);