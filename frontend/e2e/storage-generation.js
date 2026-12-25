// Settings and lesson writes must name the data generation they were prepared against.
export function generationPost(request, baseURL) {
  return async (path, data) => {
    const headers = { Origin: baseURL }
    const generation = (await request.get('/api/lessons')).headers()['x-storage-generation']
    if (generation) headers['X-Storage-Generation'] = generation
    return request.post(path, { headers, data })
  }
}
