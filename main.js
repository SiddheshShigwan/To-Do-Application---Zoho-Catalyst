/* ============================================================
   STATE
   ============================================================ */
var page = 1;
var todoItems = [];
var hasMore = false;
var isSaving = false;

/* ============================================================
   INIT
   ============================================================ */
window.onload = function () {
  setDateLabel();
  getTodos();
  initModal();
  initEditor();
  initKeyboardShortcuts();
};

function setDateLabel() {
  var el = document.getElementById('date-label');
  if (!el) return;
  el.textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric'
  });
}

/* ============================================================
   GET API
   ============================================================ */
function getTodos() {
  $.ajax({
    url: '/server/to_do_list_function/all?page=' + page + '&perPage=200',
    success: function (data) {
      var items = data.data.todoItems;
      var more  = data.data.hasMore;
      window.todoItems = Array.from(
        new Map(
          Array.from(window.todoItems)
            .concat(items)
            .map(function (item) { return [item.id, item]; })
        ).values()
      );
      window.hasMore = more;
      renderTodos();
    },
    error: function (err) {
      console.error('Failed to fetch todos:', err);
    },
    complete: function () {
      $('#infinite-scroll-loader').addClass('hidden');
      $('#page-loader').addClass('hidden');
      $('#layout').removeClass('hidden');
    }
  });
}

/* ============================================================
   POST API  —  sends { title, notes } to backend
   ============================================================ */
function createTodo(title, notes) {
  return $.ajax({
    method: 'POST',
    contentType: 'application/json',
    url: '/server/to_do_list_function/add',
    data: JSON.stringify({ title: title, notes: notes })
  });
}

/* ============================================================
   DELETE API
   ============================================================ */
function deleteTodo(id) {
  $('#del-btn-' + id).addClass('hidden');
  $('#del-loader-' + id).removeClass('hidden');

  $.ajax({
    method: 'DELETE',
    url: '/server/to_do_list_function/' + id,
    success: function () {
      todoItems = todoItems.filter(function (obj) { return obj.id !== id; });
      renderTodos();
    },
    error: function (err) {
      console.error('Failed to delete:', err);
      $('#del-btn-' + id).removeClass('hidden');
      $('#del-loader-' + id).addClass('hidden');
    }
  });
}

/* ============================================================
   RENDER
   ============================================================ */
function renderTodos() {
  var $tasks = $('#tasks');
  updateTaskCount();

  if (!todoItems.length) {
    $tasks.html(
      '<div class="empty-state">' +
        '<div class="empty-state__icon">✦</div>' +
        '<h3>No notes yet</h3>' +
        '<p>Click the + button to create your first note.</p>' +
      '</div>'
    );
    return;
  }

  var html = '';
  todoItems.forEach(function (item, index) {
    var num   = '#' + String(index + 1).padStart(2, '0');
    var title = item.title ? escapeHtml(item.title) : escapeHtml(item.notes || '');
    var notes = item.notes ? escapeHtml(item.notes) : '';

    html +=
      '<div class="task-card" id="card-' + item.id + '" style="animation-delay:' + Math.min(index * 40, 300) + 'ms">' +
        '<div class="task-card__header">' +
          '<span class="task-card__num">' + num + '</span>' +
          '<button class="task-card__delete" id="del-btn-' + item.id + '" onclick="deleteTodo(\'' + item.id + '\')" aria-label="Delete note" title="Delete">' +
            '<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">' +
              '<polyline points="3 6 5 6 21 6"/>' +
              '<path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>' +
              '<path d="M10 11v6M14 11v6M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/>' +
            '</svg>' +
          '</button>' +
          '<div class="task-card__del-loader hidden" id="del-loader-' + item.id + '"></div>' +
        '</div>' +
        (title ? '<p class="task-card__title">' + title + '</p>' : '') +
        (notes ? '<div class="task-card__content"><p>' + notes + '</p></div>' : '') +
      '</div>';
  });

  $tasks.html(html);

  // Infinite scroll — observe last card
  var lastId   = todoItems[todoItems.length - 1].id;
  var lastCard = document.getElementById('card-' + lastId);
  if (lastCard) {
    var observer = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting && hasMore) {
        page += 1;
        $('#infinite-scroll-loader').removeClass('hidden');
        getTodos();
        observer.disconnect();
      }
    });
    observer.observe(lastCard);
  }
}

function updateTaskCount() {
  var count = todoItems.length;
  $('#task-count-label').text(count + (count === 1 ? ' note' : ' notes'));
}

function escapeHtml(str) {
  var div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

/* ============================================================
   MODAL
   ============================================================ */
function initModal() {
  var overlay = document.getElementById('modal-overlay');

  document.getElementById('fab-btn').addEventListener('click', openModal);
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('cancel-btn').addEventListener('click', closeModal);
  document.getElementById('save-btn').addEventListener('click', handleSave);

  overlay.addEventListener('click', function (e) {
    if (e.target === overlay) closeModal();
  });
}

function openModal() {
  document.getElementById('modal-overlay').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  setTimeout(function () {
    document.getElementById('note-title').focus();
  }, 250);
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
  document.body.style.overflow = '';
  clearModal();
}

function clearModal() {
  document.getElementById('note-title').value = '';
  document.getElementById('note-content').innerHTML = '';
  document.getElementById('note-title').classList.remove('error');
  $('#error-msg').addClass('hidden');
  $('#title-count').text('0');
  $('#content-count').text('0');
  updateToolbarState();
}

/* ============================================================
   SAVE HANDLER
   — reads Title input + Notes from rich text editor
   — sends { title, notes } to POST /add
   — triggered by Save Note button AND all keyboard shortcuts
   ============================================================ */
function handleSave() {
  if (isSaving) return;

  var title = document.getElementById('note-title').value.trim();
  var notes = document.getElementById('note-content').innerText.trim();

  // Frontend validation
  if (!title) {
    showError('Title cannot be empty.');
    document.getElementById('note-title').classList.add('error');
    document.getElementById('note-title').focus();
    return;
  }

  $('#error-msg').addClass('hidden');
  document.getElementById('note-title').classList.remove('error');

  // Set loading state
  isSaving = true;
  $('#save-btn').prop('disabled', true);
  $('#save-btn-text').text('Saving...');
  $('#save-spinner').removeClass('hidden');

  // POST to backend with title and notes
  createTodo(title, notes)
    .done(function (data) {
      var todoItem = data.data.todoItem;
      todoItem.title = title;
      todoItem.notes = notes;
      todoItems = [todoItem].concat(todoItems);
      renderTodos();
      closeModal();
    })
    .fail(function (err) {
      console.error('Save failed:', err);
      showError('Failed to save note. Please try again.');
    })
    .always(function () {
      isSaving = false;
      $('#save-btn').prop('disabled', false);
      $('#save-btn-text').text('Save Note');
      $('#save-spinner').addClass('hidden');
    });
}

function showError(msg) {
  document.getElementById('error-text').textContent = msg;
  $('#error-msg').removeClass('hidden');
}

/* ============================================================
   RICH TEXT EDITOR
   ============================================================ */
function initEditor() {
  document.querySelectorAll('.toolbar__btn').forEach(function (btn) {
    btn.addEventListener('mousedown', function (e) {
      e.preventDefault();
      document.execCommand(btn.getAttribute('data-cmd'), false, null);
      updateToolbarState();
      updateContentCounter();
    });
  });

  var editor = document.getElementById('note-content');
  editor.addEventListener('keyup', function () {
    updateToolbarState();
    updateContentCounter();
  });
  editor.addEventListener('mouseup', updateToolbarState);

  document.getElementById('note-title').addEventListener('input', function () {
    $('#title-count').text(this.value.length);
  });
}

function updateToolbarState() {
  document.querySelectorAll('.toolbar__btn').forEach(function (btn) {
    var cmd = btn.getAttribute('data-cmd');
    if (['bold', 'italic', 'underline', 'insertUnorderedList'].includes(cmd)) {
      btn.classList.toggle('active', document.queryCommandState(cmd));
    }
  });
}

function updateContentCounter() {
  var text = document.getElementById('note-content').innerText || '';
  $('#content-count').text(text.length);
}

/* ============================================================
   KEYBOARD SHORTCUTS
   Escape           → close modal
   Ctrl/Cmd + K     → open modal
   Ctrl/Cmd + Enter → save  (calls same handleSave as button)
   ============================================================ */
function initKeyboardShortcuts() {
  document.addEventListener('keydown', function (e) {
    var overlay = document.getElementById('modal-overlay');
    var isOpen  = !overlay.classList.contains('hidden');

    if (e.key === 'Escape' && isOpen) {
      closeModal();
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      if (!isOpen) openModal();
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && isOpen) {
      e.preventDefault();
      handleSave();
    }
  });
}