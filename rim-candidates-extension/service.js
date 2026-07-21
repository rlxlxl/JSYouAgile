const yougile = require('yougile-platform-sdk')

const Service = yougile.Service

Service.saveConfig = async ({args}) => {
  const config = args && args[0]
  if (!config || typeof config.targetColumnId !== 'string') {
    throw new Error('Не указана колонка')
  }

  const responsibleUserIds = Array.isArray(config.responsibleUserIds)
    ? config.responsibleUserIds.filter(id => typeof id === 'string' && id.trim())
    : []

  if (responsibleUserIds.length === 0) {
    throw new Error('Не указан ответственный')
  }

  const data = await Service.getData() || {}
  data.config = {
    targetColumnId: config.targetColumnId.trim(),
    responsibleUserIds: responsibleUserIds.map(id => id.trim())
  }
  await Service.setData(data)

  return data.config
}

Service.clearConfig = async () => {
  const data = await Service.getData() || {}
  delete data.config
  await Service.setData(data)
  return true
}

console.log('Расширение «Анкеты кандидатов РиМ» запущено')
yougile.workerInited()
