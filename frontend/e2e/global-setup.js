// Reads the data generation of the freshly started test server for apiHeaders().
export default async function setup(config) {
  const { baseURL } = config.projects[0].use
  const session = await fetch(baseURL + '/api/teacher-session', { method: 'POST',
    headers: { Origin: baseURL, 'Content-Type': 'application/json' }, body: '{}' })
  const cookie = session.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  const listed = await fetch(baseURL + '/api/lessons', { headers: { Cookie: cookie } })
  process.env.QUEST_TEST_GENERATION = listed.headers.get('x-storage-generation') ?? ''
}
