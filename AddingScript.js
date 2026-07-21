var debounceTimers = {}
var assignTimers = {}
var duplicateTimers = {}
var memoryDone = {}

var TARGET_COLUMN_ID = 'ebda9688-e761-43af-b923-940cc5158821' //id колонки куда задачи записываются
var RESPONSIBLE_USER_IDS = [
  '67890e0a-3010-43e4-9cc2-66363622013a'
  // второй id
  // третий id
]
// метка дубля в названии (нативный цвет карточки из конфигуратора недоступен)
var DUPLICATE_FIO_PREFIX = '🔁 '
// цвет углов карточки через task.ui
var DUPLICATE_FIO_BG = '#b8f55a'

var FIELD_LABELS = {
  phone: 'Номер телефона',
  telegram: 'Ник в Telegram',
  email: 'Адрес электронной почты',
  faculty: 'Факультет',
  group: 'Группа/Направление',
  course: 'Курс обучения',
  desiredDirection: 'Желаемое направление разработки/обучения',
  activityType: 'Вид деятельности',
  skills: 'Навыки',
  experience: 'Опыт работы/участия в проектах',
  source: 'Откуда узнали'
}

function formatFormDescription(raw) {
  if (!raw || raw.trim() === '') return ''

  var text = raw.trim()
  var parsed

  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return text
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return text
  }

  var lines = []
  var knownKeys = Object.keys(FIELD_LABELS)
  var used = {}

  for (var i = 0; i < knownKeys.length; i++) {
    var key = knownKeys[i]
    var value = parsed[key]
    if (value === undefined || value === null) continue
    value = String(value).trim()
    if (value === '') continue
    lines.push(FIELD_LABELS[key] + ': ' + value)
    used[key] = true
  }

  for (var k in parsed) {
    if (!Object.prototype.hasOwnProperty.call(parsed, k)) continue
    if (used[k]) continue
    var v = parsed[k]
    if (v === undefined || v === null) continue
    v = String(v).trim()
    if (v === '') continue
    lines.push(k + ': ' + v)
  }

  return lines.length > 0 ? lines.join('<br><br>') : text
}

function getResponsibleUsers() {
  var users = []
  for (var i = 0; i < RESPONSIBLE_USER_IDS.length; i++) {
    var user = Users.get(RESPONSIBLE_USER_IDS[i])
    if (user) users.push(user)
  }
  return users
}

function areAllResponsibleAssigned(task, users) {
  for (var i = 0; i < users.length; i++) {
    if (!Users.isUserAssigned(users[i], task)) return false
  }
  return users.length > 0
}

function isInTargetColumn(task) {
  if (task.up() && task.up().id === TARGET_COLUMN_ID) return true

  var column = Items.get(TARGET_COLUMN_ID)
  if (!column) return false

  var tasks = column.list()
  for (var i = 0; i < tasks.length; i++) {
    if (tasks[i] && tasks[i].id === task.id) return true
  }
  return false
}

function normalizeFio(name) {
  if (!name) return ''
  var text = String(name).trim()
  if (text.indexOf(DUPLICATE_FIO_PREFIX) === 0) {
    text = text.slice(DUPLICATE_FIO_PREFIX.length)
  }
  return text.toLowerCase().replace(/\s+/g, ' ')
}

function paintDuplicateCard(task) {
  if (!task) return

  var fresh = Items.get(task.id) || task
  if (!fresh) return

  var name = String(fresh.name || '')
  if (name.indexOf(DUPLICATE_FIO_PREFIX) !== 0) {
    fresh.name = DUPLICATE_FIO_PREFIX + name
  }

  var data = fresh.getData() || {}
  if (!data.duplicateFio) {
    data.duplicateFio = true
    fresh.setData(data)
  }

  if (!fresh.ui) return

  fresh.ui.clear()
  fresh.ui.style.background = DUPLICATE_FIO_BG
  if (fresh.ui.refresh) fresh.ui.refresh()

  var badge = UI.text('ДУБЛЬ')
  badge.style = {
    fontSize: '11px',
    fontWeight: 'bold',
    color: '#b8f55a',
    position: 'absolute',
    right: '6px',
    top: '2px'
  }
  fresh.ui.add(badge)
}

function collectBoardTasks(column) {
  var result = []
  var board = column.up && column.up()
  var lists = board ? board.list() : [column]

  for (var c = 0; c < lists.length; c++) {
    var list = lists[c].list()
    for (var i = 0; i < list.length; i++) {
      var t = list[i]
      if (!t || !t.name) continue
      if (t.isArchived && t.isArchived()) continue
      result.push(t)
    }
  }
  return result
}

function findDuplicateMatches(fio, tasks) {
  var matches = []
  var seen = {}

  for (var i = 0; i < tasks.length; i++) {
    var t = tasks[i]
    if (!t || !t.id || seen[t.id]) continue
    if (normalizeFio(t.name) !== fio) continue
    seen[t.id] = true
    matches.push(t)
  }
  return matches
}

function markDuplicateFio(task) {
  if (task.type !== 'Task') return
  if (!isInTargetColumn(task)) return

  var fio = normalizeFio(task.name)
  if (!fio) return

  var column = Items.get(TARGET_COLUMN_ID)
  if (!column) return

  var matches = findDuplicateMatches(fio, collectBoardTasks(column))
  if (matches.length < 2) return

  // красим и новую, и уже существующую (все совпадения по ФИО)
  for (var j = 0; j < matches.length; j++) {
    paintDuplicateCard(matches[j])
  }
}

function assignResponsible(task) {
  if (task.type !== 'Task') return
  if (!isInTargetColumn(task)) return

  var data = task.getData() || {}
  if (data.responsibleAssigned) return

  var users = getResponsibleUsers()
  if (users.length === 0) return

  if (areAllResponsibleAssigned(task, users)) {
    data.responsibleAssigned = true
    task.setData(data)
    return
  }

  Users.assignUser(users, task)
  for (var i = 0; i < users.length; i++) {
    Users.addToChat(users[i], task)
  }

  data.responsibleAssigned = true
  task.setData(data)
}

function scheduleAssign(taskId) {
  if (assignTimers[taskId]) {
    clearTimeout(assignTimers[taskId])
  }

  assignTimers[taskId] = setTimeout(function () {
    var freshTask = Items.get(taskId)
    if (freshTask) assignResponsible(freshTask)
    delete assignTimers[taskId]
  }, 500)
}

function scheduleDuplicateCheck(taskId) {
  if (duplicateTimers[taskId]) {
    clearTimeout(duplicateTimers[taskId])
  }

  duplicateTimers[taskId] = setTimeout(function () {
    var freshTask = Items.get(taskId)
    if (freshTask) markDuplicateFio(freshTask)
    delete duplicateTimers[taskId]
  }, 700)
}

function copyDescriptionToChat(task) {
  if (task.type !== 'Task') return
  if (!isInTargetColumn(task)) return

  var taskId = task.id
  var data = task.getData() || {}
  if (memoryDone[taskId] || data.descriptionCopiedToChat) return

  var raw = Chat.getDescription(task)
  if (!raw || raw.trim() === '') return

  var description = formatFormDescription(raw)
  if (!description) return

  // флаг до setDescription, чтобы onUpdate от перезаписи описания не запостил снова
  memoryDone[taskId] = true
  data.descriptionCopiedToChat = true
  task.setData(data)

  if (description !== raw) {
    Chat.setDescription(task, description)
  }

  Chat.postMessage(task, '', description)
}

Items.onAdd = function (task) {
  if (task.type !== 'Task') return
  scheduleAssign(task.id)
  scheduleDuplicateCheck(task.id)
}

Items.onUpdate = function (task) {
  if (task.type !== 'Task') return

  var taskId = task.id
  var data = task.getData() || {}

  if (!data.responsibleAssigned) {
    scheduleAssign(taskId)
  }

  scheduleDuplicateCheck(taskId)

  if (memoryDone[taskId] || data.descriptionCopiedToChat) return

  if (debounceTimers[taskId]) {
    clearTimeout(debounceTimers[taskId])
  }

  debounceTimers[taskId] = setTimeout(function () {
    var freshTask = Items.get(taskId)
    if (freshTask) copyDescriptionToChat(freshTask)
    delete debounceTimers[taskId]
  }, 3000)
}

// перекраска при отрисовке колонки (ui сбрасывается при обновлении доски)
Items.onList = function (container, items) {
  if (container.type !== 'Column' || container.id !== TARGET_COLUMN_ID) {
    return items
  }

  var byFio = {}
  for (var i = 0; i < items.length; i++) {
    var t = items[i]
    if (!t || !t.name) continue
    if (t.isArchived && t.isArchived()) continue
    var fio = normalizeFio(t.name)
    if (!fio) continue
    if (!byFio[fio]) byFio[fio] = []
    byFio[fio].push(t)
  }

  for (var key in byFio) {
    if (!Object.prototype.hasOwnProperty.call(byFio, key)) continue
    if (byFio[key].length < 2) continue
    for (var j = 0; j < byFio[key].length; j++) {
      paintDuplicateCard(byFio[key][j])
    }
  }

  return items
}
