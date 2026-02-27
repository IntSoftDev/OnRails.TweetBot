// Basic test to verify Jest setup
describe('Project Setup', () => {
  it('should run tests successfully', () => {
    expect(true).toBe(true);
  });

  it('should support TypeScript', () => {
    const value: string = 'TypeScript works';
    expect(value).toBe('TypeScript works');
  });
});
