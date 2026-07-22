require('yougile-ui')

var debounceTimers = {}
var assignTimers = {}
var duplicateTimers = {}
var memoryDone = {}
var extensionConfig = null
var handlersRegistered = false

var DUPLICATE_FIO_PREFIX = '🔁 '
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

function getTargetColumnId() {
  return extensionConfig && extensionConfig.targetColumnId
}

function getResponsibleUserIds() {
  return extensionConfig && extensionConfig.responsibleUserIds || []
}

function collectColumns() {
  var result = []
  var projects = Current.company.list()

  for (var p = 0; p < projects.length; p++) {
    var project = projects[p]
    var boards = project.list()
    for (var b = 0; b < boards.length; b++) {
      var board = boards[b]
      var columns = board.list()
      for (var c = 0; c < columns.length; c++) {
        result.push({
          id: columns[c].id,
          label: project.name + ' / ' + board.name + ' / ' + columns[c].name
        })
      }
    }
  }

  return result
}

function collectUsers() {
  var users = Users.listAll()
  var result = []

  for (var i = 0; i < users.length; i++) {
    result.push({
      id: users[i].id,
      label: users[i].name + (users[i].email ? ' (' + users[i].email + ')' : '')
    })
  }

  return result
}

function openConfigPopup() {
  var columns = collectColumns()
  var users = collectUsers()

  if (columns.length === 0) {
    Notifier.error('Расширение РиМ: в компании не найдены колонки')
    return
  }
  if (users.length === 0) {
    Notifier.error('Расширение РиМ: в компании не найдены пользователи')
    return
  }

  var state = {
    targetColumnId: extensionConfig && extensionConfig.targetColumnId || '',
    responsibleUserIds: {}
  }

  var savedUsers = extensionConfig && extensionConfig.responsibleUserIds || []
  for (var s = 0; s < savedUsers.length; s++) {
    state.responsibleUserIds[savedUsers[s]] = true
  }

  var root = UI.panel()
  root.style = {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    maxHeight: '70vh',
    overflowY: 'auto'
  }

  function render() {
    root.clear()

    var columnTitle = UI.text('1. Выберите колонку для заявок')
    columnTitle.style = {fontWeight: 'bold'}
    root.add(columnTitle)

    var columnsPanel = UI.panel()
    columnsPanel.style = {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px'
    }
    for (var c = 0; c < columns.length; c++) {
      ;(function (column) {
        var button = UI.button({
          title: column.label,
          size: 'md',
          color: state.targetColumnId === column.id ? 'primary' : 'secondary',
          onClick: function () {
            state.targetColumnId = column.id
            render()
          }
        })
        columnsPanel.add(button)
      })(columns[c])
    }
    root.add(columnsPanel)

    var usersTitle = UI.text('2. Выберите ответственных')
    usersTitle.style = {fontWeight: 'bold', marginTop: '8px'}
    root.add(usersTitle)

    var usersPanel = UI.panel()
    usersPanel.style = {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px'
    }
    for (var u = 0; u < users.length; u++) {
      ;(function (user) {
        usersPanel.add(UI.checkbox({
          value: !!state.responsibleUserIds[user.id],
          label: user.label,
          onChange: function (checked) {
            state.responsibleUserIds[user.id] = checked
          }
        }))
      })(users[u])
    }
    root.add(usersPanel)

    var saveButton = UI.button({
      title: 'Сохранить настройки',
      size: 'lg',
      color: 'primary',
      onClick: async function () {
        var selectedUserIds = []
        for (var id in state.responsibleUserIds) {
          if (
            Object.prototype.hasOwnProperty.call(state.responsibleUserIds, id) &&
            state.responsibleUserIds[id]
          ) {
            selectedUserIds.push(id)
          }
        }

        if (!state.targetColumnId) {
          Notifier.error('Выберите колонку')
          return
        }
        if (selectedUserIds.length === 0) {
          Notifier.error('Выберите хотя бы одного ответственного')
          return
        }

        try {
          extensionConfig = await Service.saveConfig({
            targetColumnId: state.targetColumnId,
            responsibleUserIds: selectedUserIds
          })
          registerHandlers()
          UI.closePopup()
          Notifier.success('Настройки расширения РиМ сохранены')
        } catch (error) {
          Notifier.error('Не удалось сохранить настройки: ' + error.message)
        }
      }
    })
    saveButton.style = {marginTop: '8px'}
    root.add(saveButton)
  }

  render()
  UI.openPopup('Настройка расширения РиМ', root, undefined, {
    isNew: true,
    width: 560,
    subTitle: 'Выберите колонку с анкетами и ответственных сотрудников',
    autoHeight: true,
    paddings: 24
  })
}

async function loadConfig() {
  var data = await Service.getData() || {}
  if (
    data.config &&
    data.config.targetColumnId &&
    Array.isArray(data.config.responsibleUserIds) &&
    data.config.responsibleUserIds.length > 0
  ) {
    return data.config
  }

  if (!Current.user || !Current.user.isAdmin) {
    Notifier.error(
      'Расширение РиМ не настроено. Администратор должен выбрать колонку и ответственного.'
    )
    return null
  }

  openConfigPopup()
  return null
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
  var ids = getResponsibleUserIds()
  for (var i = 0; i < ids.length; i++) {
    var user = Users.get(ids[i])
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
  var targetColumnId = getTargetColumnId()
  if (!targetColumnId) return false
  if (task.up() && task.up().id === targetColumnId) return true

  var column = Items.get(targetColumnId)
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
      var task = list[i]
      if (!task || !task.name) continue
      if (task.isArchived && task.isArchived()) continue
      result.push(task)
    }
  }
  return result
}

function findDuplicateMatches(fio, tasks) {
  var matches = []
  var seen = {}

  for (var i = 0; i < tasks.length; i++) {
    var task = tasks[i]
    if (!task || !task.id || seen[task.id]) continue
    if (normalizeFio(task.name) !== fio) continue
    seen[task.id] = true
    matches.push(task)
  }
  return matches
}

function markDuplicateFio(task) {
  if (task.type !== 'Task') return
  if (!isInTargetColumn(task)) return

  var fio = normalizeFio(task.name)
  if (!fio) return

  var column = Items.get(getTargetColumnId())
  if (!column) return

  var matches = findDuplicateMatches(fio, collectBoardTasks(column))
  if (matches.length < 2) return

  for (var i = 0; i < matches.length; i++) {
    paintDuplicateCard(matches[i])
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
  if (assignTimers[taskId]) clearTimeout(assignTimers[taskId])

  assignTimers[taskId] = setTimeout(function () {
    var freshTask = Items.get(taskId)
    if (freshTask) assignResponsible(freshTask)
    delete assignTimers[taskId]
  }, 500)
}

function scheduleDuplicateCheck(taskId) {
  if (duplicateTimers[taskId]) clearTimeout(duplicateTimers[taskId])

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

  memoryDone[taskId] = true
  data.descriptionCopiedToChat = true
  task.setData(data)

  if (description !== raw) {
    Chat.setDescription(task, description)
  }
  Chat.postMessage(task, '', description)
}

function registerHandlers() {
  if (handlersRegistered) return
  handlersRegistered = true

  Items.onAdd = function (task) {
    if (task.type !== 'Task') return
    scheduleAssign(task.id)
    scheduleDuplicateCheck(task.id)
  }

  Items.onUpdate = function (task) {
    if (task.type !== 'Task') return

    var taskId = task.id
    var data = task.getData() || {}

    if (!data.responsibleAssigned) scheduleAssign(taskId)
    scheduleDuplicateCheck(taskId)

    if (memoryDone[taskId] || data.descriptionCopiedToChat) return
    if (debounceTimers[taskId]) clearTimeout(debounceTimers[taskId])

    debounceTimers[taskId] = setTimeout(function () {
      var freshTask = Items.get(taskId)
      if (freshTask) copyDescriptionToChat(freshTask)
      delete debounceTimers[taskId]
    }, 3000)
  }

  Items.onList = function (container, items) {
    if (container.type !== 'Column' || container.id !== getTargetColumnId()) {
      return items
    }

    var byFio = {}
    for (var i = 0; i < items.length; i++) {
      var task = items[i]
      if (!task || !task.name) continue
      if (task.isArchived && task.isArchived()) continue
      var fio = normalizeFio(task.name)
      if (!fio) continue
      if (!byFio[fio]) byFio[fio] = []
      byFio[fio].push(task)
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
}

function configureExtension() {
  openConfigPopup()
}

globalThis.RimCandidatesExtension = {
  configure: configureExtension,
  getConfig: function () {
    return extensionConfig
  }
}

;(async function startExtension() {
  extensionConfig = await loadConfig()
  if (!extensionConfig) return
  registerHandlers()
})().catch(function (error) {
  console.error('Ошибка расширения РиМ', error)
  Notifier.error('Расширение РиМ не запустилось: ' + error.message)
})
