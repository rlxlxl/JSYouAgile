var debounceTimers = {}
var memoryDone = {}

var TARGET_COLUMN_ID = 'b0e1d5a4-5949-49b7-b501-005a8f430ed2'

function simpleHash(text) {
  var hash = 0
  for (var i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash) + text.charCodeAt(i)
    hash = hash & hash
  }
  return String(hash)
}

function copyDescriptionToChat(task) {
  if (task.type !== 'Task') return

  if (!task.up() || task.up().id !== TARGET_COLUMN_ID) return

  var description = Chat.getDescription(task)
  if (!description || description.trim() === '') return

  var taskId = task.id
  var hash = simpleHash(description)

  if (memoryDone[taskId] === hash) return

  var data = task.getData() || {}
  if (data.descriptionChatHash === hash) return

  memoryDone[taskId] = hash

  Chat.postMessage(task, '', description)
  task.setData({ descriptionChatHash: hash })
}

Items.onUpdate = function (task) {
  if (task.type !== 'Task') return

  var taskId = task.id
  if (debounceTimers[taskId]) {
    clearTimeout(debounceTimers[taskId])
  }

  debounceTimers[taskId] = setTimeout(function () {
    copyDescriptionToChat(task)
    delete debounceTimers[taskId]
  }, 3000)
}