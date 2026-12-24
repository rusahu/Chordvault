import { getLanguages } from '../settingsApi';

const caller = (data: unknown) => vi.fn().mockResolvedValue(data);

it('reads the preferred languages', async () => {
  const call = caller({ languages: ['en', 'zh'] });
  expect(await getLanguages(call)).toEqual(['en', 'zh']);
  expect(call).toHaveBeenCalledWith('GET', '/api/settings/languages');
});
