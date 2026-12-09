const profileKey = 'connectx-student-profile';
const applicationsKey = 'connectx-student-applications';
export const student = { name:'Aarav Mehta', id:'UAI2026CS047', email:'aarav.mehta@uai.edu.in', phone:'+91 98765 43210', year:'3rd Year', branch:'Computer Science & AI', university:'Universal AI University', degree:'B.Tech in Computer Science & AI', cgpa:8.4, backlogs:0, skills:['React','Python','SQL','Machine Learning'], projects:3, certifications:2, profileCompletion:82, resume:'Aarav_Mehta_Resume.pdf' };
export const opportunities = [
  {id:'op-1', company:'Vertex Labs', role:'Frontend Engineering Intern', type:'Internship', location:'Mumbai', mode:'Hybrid', package:'₹35,000 / month', deadline:'28 Dec 2026', duration:'6 months', cgpa:7.5, skills:['React','JavaScript'], description:'Build accessible product experiences with a product engineering team.', domain:'Engineering'},
  {id:'op-2', company:'Nexora Analytics', role:'Data Analyst', type:'Full-time', location:'Bengaluru', mode:'On-site', package:'₹12 LPA', deadline:'05 Jan 2027', duration:'Full-time', cgpa:8, skills:['Python','SQL'], description:'Turn business questions into measurable insights for fast-growing teams.', domain:'Analytics'},
  {id:'op-3', company:'GreenGrid AI', role:'ML Research Associate', type:'Full-time', location:'Remote', mode:'Remote', package:'₹14 LPA', deadline:'12 Jan 2027', duration:'Full-time', cgpa:8.5, skills:['Python','Machine Learning'], description:'Prototype applied ML systems for climate and energy intelligence.', domain:'AI / ML'}
];
export const hackathons = [
  {id:'hack-1', title:'Build for Bharat 2027', org:'Microsoft for Startups', deadline:'18 Dec 2026', date:'09 Jan 2027', mode:'Hybrid', status:'Upcoming', eligibility:'Open to all university students', description:'Create technology that solves a real-world challenge for the next billion users.', tags:['Product','AI','Open innovation']},
  {id:'hack-2', title:'CodeStorm AI Challenge', org:'Universal AI University', deadline:'24 Dec 2026', date:'28 Dec 2026', mode:'Online', status:'Upcoming', eligibility:'Students with an interest in AI', description:'A 48-hour sprint to ship an AI-powered campus solution.', tags:['AI','48 hours','Campus']},
  {id:'hack-3', title:'FinTech Foundry', org:'Nexora Analytics', deadline:'30 Nov 2026', date:'06 Dec 2026', mode:'Offline', status:'Completed', eligibility:'Engineering and business students', description:'Design the next generation of responsible financial products.', tags:['FinTech','Teams','Design']}
];
export const events = [
  {date:'2026-12-14', title:'Resume review workshop', kind:'Workshop', time:'4:00 PM', color:'purple'},
  {date:'2026-12-18', title:'Build for Bharat deadline', kind:'Deadline', time:'11:59 PM', color:'orange'},
  {date:'2026-12-22', title:'Vertex Labs pre-placement talk', kind:'Placement drive', time:'2:00 PM', color:'green'},
  {date:'2026-12-28', title:'CodeStorm AI Challenge', kind:'Hackathon', time:'9:00 AM', color:'blue'}
];
export const notifications = [
  {id:'n1', title:'Vertex Labs has opened applications', text:'You meet the eligibility criteria for Frontend Engineering Intern.', time:'2 hours ago', type:'Opportunity', unread:true},
  {id:'n2', title:'Resume review workshop', text:'Bring your latest resume to the Career Studio at 4:00 PM.', time:'Yesterday', type:'Workshop', unread:true},
  {id:'n3', title:'Profile verification complete', text:'Your academic information has been verified by the placement cell.', time:'3 days ago', type:'Profile', unread:false}
];
export const resources = [
  {title:'Technical interviews', count:'24 questions', icon:'code', tone:'blue', items:['Explain the virtual DOM.','Design a URL shortener.','How does indexing work in SQL?']},
  {title:'HR & behavioural', count:'18 questions', icon:'users', tone:'purple', items:['Tell me about yourself.','Describe a time you handled conflict.','Why should we hire you?']},
  {title:'DSA practice', count:'32 problems', icon:'binary', tone:'orange', items:['Arrays & hash maps','Trees & graphs','Dynamic programming']},
  {title:'Aptitude sprint', count:'15 quizzes', icon:'brain', tone:'green', items:['Quantitative ability','Logical reasoning','Verbal ability']}
];
export const getProfile = () => JSON.parse(localStorage.getItem(profileKey) || JSON.stringify(student));
export const saveProfile = (data) => { localStorage.setItem(profileKey, JSON.stringify(data)); return data; };
export const getApplications = () => JSON.parse(localStorage.getItem(applicationsKey) || '[]');
export const applyTo = (id) => { const apps=getApplications(); if(apps.includes(id)) return {ok:false,message:'You have already applied to this opportunity.'}; apps.push(id); localStorage.setItem(applicationsKey,JSON.stringify(apps)); return {ok:true,message:'Application submitted successfully.'}; };
