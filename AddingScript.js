var debounceTimers = {}
var assignTimers = {}
var memoryDone = {}

var TARGET_COLUMN_ID = 'b0e1d5a4-5949-49b7-b501-005a8f430ed2'
var RESPONSIBLE_USER_ID = '67890e0a-3010-43e4-9cc2-66363622013a'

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

  var user = Users.get(RESPONSIBLE_USER_ID)
  if (!user) return

  if (Users.isUserAssigned(user, task)) {
    data.responsibleAssigned = true
    task.setData(data)
    return
  }

  Users.assignUser(user, task)
  Users.addToChat(user, task)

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

  var description = Chat.getDescription(task)
  if (!description || description.trim() === '') return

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
