import {defineConfig} from '@hey-api/openapi-ts';

export default defineConfig({
  input: './openapi/wca.yaml',
  output: {path: './src/wca-api', entryFile: true},
  plugins: ['@hey-api/typescript'],
});
