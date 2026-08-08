const fs = require('fs');
const path = require('path');
const configYaml = path.join(__dirname, 'config.yml');
const s = fs.readFileSync(configYaml, 'utf8');
const m = s.match(/^\s*version:\s*['"]?([^'"\s#]+)['"]?\s*# The application version/m);
console.log(m ? m[1] : '0.0.0');
