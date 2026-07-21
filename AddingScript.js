var debounceTimers = {}
var assignTimers = {}
var memoryDone = {}

var TARGET_COLUMN_ID = 'ebda9688-e761-43af-b923-940cc5158821' //id колонки куда задачи записываются
var RESPONSIBLE_USER_IDS = [
  '67890e0a-3010-43e4-9cc2-66363622013a'
  // второй id
  // третий id
]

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

function simpleHash(text) {
  var hash = 0
  for (var i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash) + text.charCodeAt(i)
    hash = hash & hash
  }
  return String(hash)
}

function isInTargetColumn(task) {
  return task.up() && task.up().id === TARGET_COLUMN_ID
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

function copyDescriptionToChat(task) {
  if (task.type !== 'Task') return
  if (!isInTargetColumn(task)) return

  var raw = Chat.getDescription(task)
  if (!raw || raw.trim() === '') return

  var description = formatFormDescription(raw)
  if (!description) return

  if (description !== raw) {
    Chat.setDescription(task, description)
  }

  var taskId = task.id
  var hash = simpleHash(description)

  if (memoryDone[taskId] === hash) return

  var data = task.getData() || {}
  if (data.descriptionChatHash === hash) return

  memoryDone[taskId] = hash
  data.descriptionChatHash = hash
  task.setData(data)

  Chat.postMessage(task, '', description)
}

Items.onAdd = function (task) {
  if (task.type !== 'Task') return
  scheduleAssign(task.id)
}

Items.onUpdate = function (task) {
  if (task.type !== 'Task') return

  var taskId = task.id
  var data = task.getData() || {}

  if (!data.responsibleAssigned) {
    scheduleAssign(taskId)
  }

  if (debounceTimers[taskId]) {
    clearTimeout(debounceTimers[taskId])
  }

  debounceTimers[taskId] = setTimeout(function () {
    var freshTask = Items.get(taskId)
    if (freshTask) copyDescriptionToChat(freshTask)
    delete debounceTimers[taskId]
  }, 3000)
}
